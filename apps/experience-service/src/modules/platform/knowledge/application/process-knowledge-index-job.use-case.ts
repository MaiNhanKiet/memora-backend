import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  KnowledgeDocumentStatus,
  KnowledgeIngestionStatus,
} from '@app/contracts';
import {
  lightragDocId,
  type KnowledgeDocumentRecord,
} from '../domain/knowledge-document';
import { contentTypeOfObjectKey } from './knowledge-content';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentPatch,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import type { KnowledgeIndexJob } from './knowledge-index-queue.port';
import {
  LIGHTRAG_DOCUMENTS_PORT,
  LightragRequestError,
  type LightragDocumentsPort,
} from './lightrag-documents.port';
import { KnowledgeJobDispatcher } from './knowledge-job-dispatcher';
import { KNOWLEDGE_FALLBACK_DOCUMENT_TYPE } from './knowledge.config';

export type KnowledgeJobOutcome =
  /** The job did its work. */
  | { readonly kind: 'DONE' }
  /** Stale or no longer applicable (document gone, deactivated, newer request). */
  | { readonly kind: 'SKIPPED' }
  /** Permanent failure, already recorded on the document. Do not retry. */
  | { readonly kind: 'FAILED'; readonly code: string };

/** Thrown for a failure that BullMQ should retry. Carries the code only. */
export class KnowledgeJobRetryError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'KnowledgeJobRetryError';
  }
}

const UNEXPECTED_ERROR_CODE = 'INGESTION_ERROR';

/**
 * KNOW-INT consumer. Runs one index or removal job against the Python service and records
 * the result. The queue serialises the jobs of a document (concurrency 1), and every
 * transition re-checks status and `requestSeq` under the key lock, so a duplicate or stale
 * job changes nothing. Only an error code is stored, never document text.
 */
@Injectable()
export class ProcessKnowledgeIndexJobUseCase {
  private readonly logger = new Logger(ProcessKnowledgeIndexJobUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(LIGHTRAG_DOCUMENTS_PORT)
    private readonly lightrag: LightragDocumentsPort,
    private readonly dispatcher: KnowledgeJobDispatcher,
  ) {}

  /**
   * `isFinalAttempt`: a retryable failure on the last attempt is recorded as FAILED and
   * returned as FAILED instead of thrown. A non-final retryable failure throws
   * `KnowledgeJobRetryError`.
   */
  async execute(
    job: KnowledgeIndexJob,
    isFinalAttempt: boolean,
  ): Promise<KnowledgeJobOutcome> {
    return job.kind === 'INDEX'
      ? this.runIndex(job, isFinalAttempt)
      : this.runRemoval(job, isFinalAttempt);
  }

  private async runIndex(
    job: KnowledgeIndexJob,
    isFinalAttempt: boolean,
  ): Promise<KnowledgeJobOutcome> {
    const start = await this.begin(job, ['ACTIVE'], ['QUEUED', 'INDEXING'], {
      ingestionStatus: 'INDEXING',
    });
    if (start === undefined) {
      return { kind: 'SKIPPED' };
    }
    try {
      const result = await this.lightrag.indexDocument({
        docId: start.lightragDocId ?? lightragDocId(start.id),
        sourceKey: start.sourceAssetKey,
        contentType: contentTypeOfObjectKey(start.sourceAssetKey),
        title: start.title,
        documentType: start.documentType ?? KNOWLEDGE_FALLBACK_DOCUMENT_TYPE,
      });
      const removals = await this.finishIndex(job, result.workspace);
      await this.dispatcher.dispatch(removals);
      return { kind: 'DONE' };
    } catch (error: unknown) {
      return this.handleFailure(job, 'INDEXING', error, isFinalAttempt);
    }
  }

  /**
   * Marks the document INDEXED and, in the same transaction, supersedes every older ACTIVE
   * version of the key (status SUPERSEDED, REMOVING) so its LightRAG removal is queued only
   * now. Returns the removal jobs; empty for a stale or repeated job (nothing is superseded
   * twice, and the new version is never a removal target).
   */
  private async finishIndex(
    job: KnowledgeIndexJob,
    workspace: string | undefined,
  ): Promise<KnowledgeIndexJob[]> {
    const existing = await this.documents.findById(job.documentId);
    if (existing === undefined) {
      return [];
    }
    return this.documents.withKeyLock(existing.documentKey, async (tx) => {
      const current = await tx.findById(job.documentId);
      if (
        current === undefined ||
        current.requestSeq !== job.seq ||
        current.status !== 'ACTIVE' ||
        current.ingestionStatus !== 'INDEXING'
      ) {
        return [];
      }
      const now = new Date();
      await tx.update(current.id, {
        ingestionStatus: 'INDEXED',
        indexedAt: now,
        lastIngestionError: null,
        ...(workspace === undefined ? {} : { lightragWorkspace: workspace }),
      });
      const removals: KnowledgeIndexJob[] = [];
      for (const other of await tx.listActiveOfKey(current.documentKey)) {
        // Only older versions: a newer version activated meanwhile keeps indexing and
        // supersedes this one when it reaches INDEXED.
        if (other.id === current.id || other.versionNo > current.versionNo) {
          continue;
        }
        const seq = other.requestSeq + 1;
        await tx.update(other.id, {
          status: 'SUPERSEDED',
          ingestionStatus: 'REMOVING',
          lastIngestionError: null,
          deactivatedAt: now,
          requestSeq: seq,
        });
        removals.push({ kind: 'REMOVE', documentId: other.id, seq });
      }
      return removals;
    });
  }

  private async runRemoval(
    job: KnowledgeIndexJob,
    isFinalAttempt: boolean,
  ): Promise<KnowledgeJobOutcome> {
    const start = await this.begin(
      job,
      ['INACTIVE', 'SUPERSEDED'],
      ['REMOVING'],
      {},
    );
    if (start === undefined) {
      return { kind: 'SKIPPED' };
    }
    try {
      await this.lightrag.removeDocument(
        start.lightragDocId ?? lightragDocId(start.id),
      );
      await this.finish(job, ['INACTIVE', 'SUPERSEDED'], 'REMOVING', {
        ingestionStatus: 'REMOVED',
        lastIngestionError: null,
      });
      return { kind: 'DONE' };
    } catch (error: unknown) {
      return this.handleFailure(job, 'REMOVING', error, isFinalAttempt);
    }
  }

  /** Checks the job still applies and applies `patch`; returns the document, or undefined. */
  private async begin(
    job: KnowledgeIndexJob,
    statuses: readonly KnowledgeDocumentStatus[],
    ingestion: readonly KnowledgeIngestionStatus[],
    patch: KnowledgeDocumentPatch,
  ): Promise<KnowledgeDocumentRecord | undefined> {
    const existing = await this.documents.findById(job.documentId);
    if (existing === undefined) {
      return undefined;
    }
    return this.documents.withKeyLock(existing.documentKey, async (tx) => {
      const current = await tx.findById(job.documentId);
      if (
        current === undefined ||
        current.requestSeq !== job.seq ||
        !statuses.includes(current.status) ||
        !ingestion.includes(current.ingestionStatus)
      ) {
        return undefined;
      }
      return Object.keys(patch).length === 0
        ? current
        : tx.update(current.id, patch);
    });
  }

  private async finish(
    job: KnowledgeIndexJob,
    statuses: readonly KnowledgeDocumentStatus[],
    ingestion: KnowledgeIngestionStatus,
    patch: KnowledgeDocumentPatch,
  ): Promise<void> {
    const existing = await this.documents.findById(job.documentId);
    if (existing === undefined) {
      return;
    }
    await this.documents.withKeyLock(existing.documentKey, async (tx) => {
      const current = await tx.findById(job.documentId);
      if (
        current !== undefined &&
        current.requestSeq === job.seq &&
        statuses.includes(current.status) &&
        current.ingestionStatus === ingestion
      ) {
        await tx.update(current.id, patch);
      }
    });
  }

  private async handleFailure(
    job: KnowledgeIndexJob,
    running: 'INDEXING' | 'REMOVING',
    error: unknown,
    isFinalAttempt: boolean,
  ): Promise<KnowledgeJobOutcome> {
    const known = error instanceof LightragRequestError;
    const code = known ? error.code : UNEXPECTED_ERROR_CODE;
    const retryable = known ? error.retryable : true;
    this.logger.warn(
      `Knowledge ${job.kind} job failed: document=${job.documentId} code=${code} retryable=${retryable} final=${isFinalAttempt}`,
    );
    if (retryable && !isFinalAttempt) {
      await this.recordError(job, running, code);
      throw new KnowledgeJobRetryError(code);
    }
    await this.recordError(job, running, code, true);
    return { kind: 'FAILED', code };
  }

  /** Stores the code; `fail` also ends the run as FAILED. Only if the job is still current. */
  private async recordError(
    job: KnowledgeIndexJob,
    running: 'INDEXING' | 'REMOVING',
    code: string,
    fail = false,
  ): Promise<void> {
    const existing = await this.documents.findById(job.documentId);
    if (existing === undefined) {
      return;
    }
    await this.documents.withKeyLock(existing.documentKey, async (tx) => {
      const current = await tx.findById(job.documentId);
      if (
        current !== undefined &&
        current.requestSeq === job.seq &&
        current.ingestionStatus === running
      ) {
        await tx.update(current.id, {
          lastIngestionError: code,
          ...(fail ? { ingestionStatus: 'FAILED' as const } : {}),
        });
      }
    });
  }
}
