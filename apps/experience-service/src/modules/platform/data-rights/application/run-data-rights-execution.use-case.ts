import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EXPERIENCE_OBJECT_STORE,
  ObjectTooLargeError,
  type ExperienceObjectStorePort,
} from '../../../shared/experience-object-store/experience-object-store.port';
import {
  MEMORY_DATA_SUBJECT,
  type MemoryDataSubjectPort,
} from '../../../memory/data-subject/application/memory-data-subject.port';
import { EnqueueNotificationUseCase } from '../../notifications/application/enqueue-notification.use-case';
import { DATA_EXPORT_MAX_BYTES } from '../data-rights.constants';
import {
  exportExpiresAt,
  isArchiveUsable,
  type DataRightsStepCode,
  type ExportArchive,
} from '../domain/data-rights-execution';
import {
  DATA_RIGHTS_REPOSITORY,
  type DataRightsRepository,
  type ExecutionContext,
  type RunOwner,
} from './data-rights.repository';
import {
  DATA_SUBJECT_RECORDS,
  DataSubjectRecordsError,
  type DataSubjectRecordsPort,
} from './data-subject-records.port';
import { buildZipArchive, type ZipEntry } from './zip-archive';

/** A step failure with a stable code; the request ends FAILED (or REJECTED) with it. */
export class DataRightsStepError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'DataRightsStepError';
  }
}

interface StepResult {
  readonly detail?: string;
  readonly archive?: ExportArchive;
  /** Ends the request REJECTED (no change was made). */
  readonly reject?: { readonly code: string; readonly reason: string };
}

/** Files and JSON gathered by the export steps of one run; uploaded by UPLOAD_ARCHIVE. */
class ExportBundle {
  private readonly entries = new Map<string, Uint8Array>();
  private size = 0;

  get remaining(): number {
    return DATA_EXPORT_MAX_BYTES - this.size;
  }

  get fileCount(): number {
    return this.entries.size;
  }

  addJson(path: string, json: string): void {
    this.add(path, new TextEncoder().encode(json));
  }

  add(path: string, bytes: Uint8Array): void {
    const previous = this.entries.get(path)?.byteLength ?? 0;
    if (this.size - previous + bytes.byteLength > DATA_EXPORT_MAX_BYTES)
      throw new DataRightsStepError('EXPORT_TOO_LARGE');
    this.size += bytes.byteLength - previous;
    this.entries.set(path, bytes);
  }

  toEntries(): ZipEntry[] {
    return [...this.entries].map(([path, bytes]) => ({ path, bytes }));
  }
}

const ONE_DAY_SECONDS = 24 * 60 * 60;
const MAX_PRESIGN_SECONDS = 7 * ONE_DAY_SECONDS;

/** Only safe relative paths enter the archive (no `..`, no absolute path, no backslash). */
function safeArchivePath(path: string): string | undefined {
  const parts = path.split('/');
  return path.length <= 300 &&
    parts.every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== '..')
    ? path
    : undefined;
}

function errorCodeOf(error: unknown): string {
  if (error instanceof DataRightsStepError) return error.code;
  if (error instanceof DataSubjectRecordsError) return error.code;
  if (error instanceof ObjectTooLargeError) return 'EXPORT_TOO_LARGE';
  return 'STEP_FAILED';
}

/**
 * DATA-01 (WP-C3): runs the steps of a started request (one BullMQ job). The run claims the
 * execution, skips steps already DONE, records each step (history included) and ends the request
 * COMPLETED, FAILED or REJECTED. It stops without an outcome when the request is put on hold,
 * failed manually or taken over by a newer run; RESUME queues a new run.
 */
@Injectable()
export class RunDataRightsExecutionUseCase {
  private readonly logger = new Logger(RunDataRightsExecutionUseCase.name);

  constructor(
    @Inject(DATA_RIGHTS_REPOSITORY)
    private readonly repository: DataRightsRepository,
    @Inject(DATA_SUBJECT_RECORDS)
    private readonly records: DataSubjectRecordsPort,
    @Inject(MEMORY_DATA_SUBJECT)
    private readonly memory: MemoryDataSubjectPort,
    @Inject(EXPERIENCE_OBJECT_STORE)
    private readonly store: ExperienceObjectStorePort,
    private readonly notifications: EnqueueNotificationUseCase,
  ) {}

  async execute(owner: RunOwner): Promise<void> {
    if (!(await this.repository.claimRun(owner))) return;
    const bundle = new ExportBundle();
    for (;;) {
      const context = await this.repository.loadExecution(owner.caseId);
      const execution = context?.execution;
      if (
        context === undefined ||
        execution === undefined ||
        context.status !== 'PROCESSING' ||
        context.onHold ||
        execution.state !== 'RUNNING' ||
        execution.attempt !== owner.attempt ||
        execution.runId !== owner.runId
      )
        return;
      const next = execution.steps.find((step) => step.status !== 'DONE');
      if (next === undefined) {
        await this.repository.finishExecution(
          owner,
          { state: 'COMPLETED' },
          new Date(),
        );
        return;
      }
      const startedAt = new Date().toISOString();
      if (
        !(await this.repository.recordStep(owner, next.code, {
          status: 'RUNNING',
          startedAt,
        }))
      )
        return;
      let result: StepResult;
      try {
        result = await this.runStep(next.code, context, bundle);
      } catch (error: unknown) {
        const errorCode = errorCodeOf(error);
        if (errorCode === 'STEP_FAILED')
          this.logger.warn(
            `Data-rights step ${next.code} of ${owner.caseId} failed: ${error instanceof Error ? error.name : 'unknown'}`,
          );
        await this.repository.recordStep(owner, next.code, {
          status: 'FAILED',
          startedAt,
          finishedAt: new Date().toISOString(),
          errorCode,
        });
        await this.repository.finishExecution(
          owner,
          { state: 'FAILED', failureCode: errorCode },
          new Date(),
        );
        return;
      }
      if (result.reject !== undefined) {
        await this.repository.recordStep(owner, next.code, {
          status: 'FAILED',
          startedAt,
          finishedAt: new Date().toISOString(),
          errorCode: result.reject.code,
          detail: result.reject.reason,
        });
        await this.repository.finishExecution(
          owner,
          {
            state: 'REJECTED',
            failureCode: result.reject.code,
            reason: result.reject.reason,
          },
          new Date(),
        );
        return;
      }
      if (
        !(await this.repository.recordStep(
          owner,
          next.code,
          {
            status: 'DONE',
            startedAt,
            finishedAt: new Date().toISOString(),
            ...(result.detail === undefined ? {} : { detail: result.detail }),
          },
          result.archive,
        ))
      )
        return;
    }
  }

  private async runStep(
    code: DataRightsStepCode,
    context: ExecutionContext,
    bundle: ExportBundle,
  ): Promise<StepResult> {
    const subject = context.requesterCustomerIdentityId;
    switch (code) {
      case 'COLLECT_ACCOUNT': {
        const account = await this.records.exportAccount(subject);
        bundle.addJson('account.json', account.dataJson);
        return { detail: 'Account profile collected' };
      }
      case 'COLLECT_ORDERS': {
        const orders = await this.records.exportOrders(subject);
        bundle.addJson('orders-and-payments.json', orders.dataJson);
        return { detail: 'Orders and payments collected' };
      }
      case 'COLLECT_OPERATIONS':
        return this.collectOperations(subject, bundle);
      case 'COLLECT_MEMORY':
        return this.collectMemory(subject, bundle);
      case 'UPLOAD_ARCHIVE':
        return this.uploadArchive(context, bundle);
      case 'SEND_LINK':
        return this.sendLink(context);
      case 'ERASE_PERSONALIZATION_SOURCES':
        return this.erasePersonalization(context);
      case 'ERASE_MEMORY_CARDS': {
        const { erased } = await this.memory.eraseOwnerCards(
          subject,
          new Date(),
        );
        return { detail: `${erased} memory card(s) moved to ERASED` };
      }
      case 'REVOKE_MEMORY_ACCESS': {
        const { revoked } = await this.memory.revokeOwnerAccess(
          subject,
          context.assignedAdminUserId,
          new Date(),
        );
        return {
          detail: `${revoked} access grant(s) or invitation(s) revoked`,
        };
      }
      case 'DELETE_MEMORY_MEDIA': {
        const { objectsDeleted } =
          await this.memory.deleteErasedCardMedia(subject);
        return { detail: `${objectsDeleted} media file(s) deleted` };
      }
      case 'DELETE_MEMORY_CONTENTS': {
        const { deleted } = await this.memory.deleteErasedCardContents(subject);
        return { detail: `${deleted} memory content item(s) deleted` };
      }
    }
  }

  private async collectOperations(
    subject: string,
    bundle: ExportBundle,
  ): Promise<StepResult> {
    const operations = await this.records.exportOperations(subject);
    bundle.addJson('claims-consents-personalization.json', operations.dataJson);
    let files = 0;
    for (const file of operations.files) {
      const path = safeArchivePath(file.path);
      if (path === undefined) continue;
      const bytes = await this.records.downloadFile(
        file.downloadUrl,
        bundle.remaining,
      );
      if (bytes === undefined) continue;
      bundle.add(`personalization-files/${path}`, bytes);
      files += 1;
    }
    return {
      detail: `Claims, consents and personalization collected with ${files} original file(s)`,
    };
  }

  private async collectMemory(
    subject: string,
    bundle: ExportBundle,
  ): Promise<StepResult> {
    const memories = await this.memory.exportOwnerMemories(subject);
    bundle.addJson('memories.json', JSON.stringify(memories.data));
    let files = 0;
    for (const media of memories.media) {
      const path = safeArchivePath(media.path);
      if (path === undefined) continue;
      const bytes = await this.memory.readMedia(media.key, bundle.remaining);
      if (bytes === undefined) continue;
      bundle.add(`memory-files/${path}`, bytes);
      files += 1;
    }
    return { detail: `Memories collected with ${files} media file(s)` };
  }

  private async uploadArchive(
    context: ExecutionContext,
    bundle: ExportBundle,
  ): Promise<StepResult> {
    const now = new Date();
    bundle.addJson(
      'manifest.json',
      JSON.stringify({
        requestNo: context.requestNo,
        generatedAt: now.toISOString(),
        files: bundle.toEntries().map((entry) => entry.path),
      }),
    );
    const zip = buildZipArchive(bundle.toEntries(), now);
    const objectKey = `data-exports/${context.caseId}/${now.getTime()}.zip`;
    await this.store.putObject(objectKey, zip, 'application/zip');
    const archive: ExportArchive = {
      objectKey,
      sizeBytes: zip.byteLength,
      fileCount: bundle.fileCount,
      uploadedAt: now.toISOString(),
      expiresAt: exportExpiresAt(now).toISOString(),
    };
    return {
      archive,
      detail: `Archive stored (${bundle.fileCount} file(s), ${zip.byteLength} bytes)`,
    };
  }

  private async sendLink(context: ExecutionContext): Promise<StepResult> {
    const now = new Date();
    const archive = context.execution?.archive;
    if (!isArchiveUsable(archive, now))
      throw new DataRightsStepError('EXPORT_ARCHIVE_MISSING');
    const { verifiedEmail } = await this.records.exportAccount(
      context.requesterCustomerIdentityId,
    );
    if (verifiedEmail === undefined || verifiedEmail.trim() === '')
      throw new DataRightsStepError('REQUESTER_EMAIL_NOT_VERIFIED');
    const seconds = Math.min(
      MAX_PRESIGN_SECONDS,
      Math.floor((Date.parse(archive.expiresAt) - now.getTime()) / 1000),
    );
    const downloadUrl = await this.store.presignDownload(
      archive.objectKey,
      seconds,
      `memora-data-${context.requestNo}.zip`,
    );
    const expiresOn = new Date(archive.expiresAt).toLocaleDateString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
    });
    // Same archive, same dedupe key: a repeat after a crash never sends a second email.
    const sent = await this.notifications.execute({
      dedupeKey: `data-export:${context.caseId}:${Date.parse(archive.uploadedAt)}`,
      notificationType: 'DATA_EXPORT_READY',
      recipientEmail: verifiedEmail,
      recipientCustomerIdentityId: context.requesterCustomerIdentityId,
      referenceType: 'DATA_RIGHTS_REQUEST',
      referenceId: context.caseId,
      variables: {
        requestNo: context.requestNo,
        expiresOn,
        downloadUrl,
      },
    });
    return {
      archive: { ...archive, emailedAt: now.toISOString() },
      detail: `Download link emailed to the verified requester (notification ${sent.notificationId})`,
    };
  }

  private async erasePersonalization(
    context: ExecutionContext,
  ): Promise<StepResult> {
    const result = await this.records.erasePersonalization(
      context.requesterCustomerIdentityId,
      context.caseId,
    );
    if (result.outcome === 'NOT_LOCKED') {
      const orders = (result.unlockedOrderIds ?? []).join(', ');
      return {
        reject: {
          code: 'PERSONALIZATION_NOT_LOCKED',
          reason: `Rings of order(s) ${orders} are not production-locked yet. Their personalization data is removed by cancelling the order (C2); nothing was deleted.`,
        },
      };
    }
    if (result.outcome === 'NOTHING_TO_ERASE')
      return { detail: 'No personalization data to delete' };
    return {
      detail: `${result.ordersErased} order(s) erased, ${result.objectsDeleted} file(s) deleted, locked artwork of ${result.artworkRetained} ring(s) kept until the warranty ends`,
    };
  }
}
