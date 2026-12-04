import type {
  KnowledgeDocumentStatus,
  KnowledgeIngestionStatus,
} from '@app/contracts';
import type { KnowledgeDocumentRecord } from '../domain/knowledge-document';

export interface KnowledgeDocumentFilter {
  readonly status?: KnowledgeDocumentStatus;
  readonly documentType?: string;
  readonly documentKey?: string;
}

export interface NewKnowledgeDocument {
  readonly id: string;
  readonly documentKey: string;
  readonly versionNo: number;
  readonly title: string;
  readonly documentType: string;
  readonly sourceAssetKey: string;
  readonly checksum: string;
  readonly uploadedByUserId: string;
  readonly supersedesDocumentId: string | undefined;
}

/** `null` clears a nullable column; an omitted field is left as it is. */
export interface KnowledgeDocumentPatch {
  readonly status?: KnowledgeDocumentStatus;
  readonly ingestionStatus?: KnowledgeIngestionStatus;
  readonly lastIngestionError?: string | null;
  readonly reviewedByUserId?: string | null;
  readonly reviewedAt?: Date | null;
  readonly activatedAt?: Date | null;
  readonly deactivatedAt?: Date | null;
  readonly indexedAt?: Date | null;
  readonly lightragDocId?: string;
  readonly lightragWorkspace?: string;
  readonly requestSeq?: number;
}

/** Raised by `insert` when (document_key, version_no) or the id already exists. */
export class KnowledgeDocumentDuplicateError extends Error {
  constructor() {
    super('Knowledge document already exists');
    this.name = 'KnowledgeDocumentDuplicateError';
  }
}

/** Reads and writes inside one transaction that holds the per-document-key lock. */
export interface KnowledgeDocumentTx {
  findById(id: string): Promise<KnowledgeDocumentRecord | undefined>;
  /** Every ACTIVE version of the key (several while a new version is not INDEXED yet). */
  listActiveOfKey(documentKey: string): Promise<KnowledgeDocumentRecord[]>;
  /** The newest ACTIVE version of the key, if any. */
  findActiveOfKey(
    documentKey: string,
  ): Promise<KnowledgeDocumentRecord | undefined>;
  /** Highest `version_no` of the key, 0 when the key is new. */
  lastVersionNo(documentKey: string): Promise<number>;
  insert(input: NewKnowledgeDocument): Promise<KnowledgeDocumentRecord>;
  update(
    id: string,
    patch: KnowledgeDocumentPatch,
  ): Promise<KnowledgeDocumentRecord>;
}

export interface KnowledgeDocumentRepository {
  findById(id: string): Promise<KnowledgeDocumentRecord | undefined>;
  list(
    filter: KnowledgeDocumentFilter,
    page: number,
    limit: number,
  ): Promise<{ items: KnowledgeDocumentRecord[]; total: number }>;
  /**
   * One transaction under a per-`document_key` advisory lock. Everything that changes the
   * state of a document runs here, so two requests for one key never interleave.
   */
  withKeyLock<T>(
    documentKey: string,
    work: (tx: KnowledgeDocumentTx) => Promise<T>,
  ): Promise<T>;
}

export const KNOWLEDGE_DOCUMENT_REPOSITORY = Symbol(
  'KNOWLEDGE_DOCUMENT_REPOSITORY',
);
