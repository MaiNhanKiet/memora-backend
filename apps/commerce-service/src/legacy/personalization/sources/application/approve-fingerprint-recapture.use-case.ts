import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ApproveFingerprintRecaptureRequest,
  SourceProcessing,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from '../../shared/order-context/order-personalization-context.port';
import {
  RECAPTURE_REPOSITORY,
  type RecaptureRepository,
} from './recapture.repository';
import { sourceErrors, SourceReason } from './sources.errors';

export const RECAPTURE_REASON_MAX_LENGTH = 500;

/** The design may still change: the customer has not approved it, or a change was asked. */
const OPEN_VERSION_STATUSES: ReadonlySet<string> = new Set([
  'DRAFT',
  'CHANGES_REQUESTED',
]);

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * PERSO-041. A Manager lets the customer be captured again: the accepted fingerprint source is
 * discarded, its bindings released and its files deleted. Store staff then open a session as
 * usual; one new accepted sample uses up the permission (a COMPLETED session blocks again).
 */
@Injectable()
export class ApproveFingerprintRecaptureUseCase {
  private readonly logger = new Logger(ApproveFingerprintRecaptureUseCase.name);

  constructor(
    @Inject(RECAPTURE_REPOSITORY)
    private readonly sources: RecaptureRepository,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    request: ApproveFingerprintRecaptureRequest,
  ): Promise<SourceProcessing> {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    if (typeof request.sourceId !== 'string' || !UUID.test(request.sourceId)) {
      throw sourceErrors.invalid(SourceReason.INVALID_SOURCE_ID);
    }
    const reason =
      typeof request.reason === 'string' ? request.reason.trim() : '';
    if (reason === '' || reason.length > RECAPTURE_REASON_MAX_LENGTH) {
      throw sourceErrors.invalid(SourceReason.INVALID_RECAPTURE_REASON);
    }
    const sourceId = request.sourceId.toLowerCase();

    const source = await this.sources.findCandidate(sourceId);
    if (source === undefined) {
      throw sourceErrors.notFound(SourceReason.SOURCE_NOT_FOUND);
    }
    if (
      source.sourceType !== 'FINGERPRINT' ||
      source.orderId === undefined ||
      source.consentId === undefined ||
      source.ringItemIds.length === 0
    ) {
      throw sourceErrors.conflict(SourceReason.SOURCE_NOT_READY);
    }
    if (source.consentStatus !== 'ACCEPTED') {
      throw sourceErrors.conflict(SourceReason.CONSENT_NOT_ACCEPTED);
    }
    await this.requireDesignOpen(source.orderId, source.ringItemIds);

    const keys = await this.sources.discard({
      sourceId,
      consentId: source.consentId,
      managerUserId: manager.userId,
      reason,
      now: new Date(),
    });
    if (keys === undefined) {
      throw sourceErrors.notFound(SourceReason.SOURCE_NOT_FOUND);
    }
    await this.deleteFiles(sourceId, keys);
    return { sourceId, sourceType: 'FINGERPRINT', status: 'DELETED' };
  }

  /** Throws 503 through the port when Commerce is down: fail closed. */
  private async requireDesignOpen(
    orderId: string,
    ringItemIds: readonly string[],
  ): Promise<void> {
    const order = await this.orders.getOrderPersonalizationContext(orderId);
    const statuses = new Map(
      (order?.ringItems ?? []).map((item) => [
        item.ringItemId.toLowerCase(),
        item.versionStatus,
      ]),
    );
    const open = ringItemIds.every((id) =>
      OPEN_VERSION_STATUSES.has(statuses.get(id.toLowerCase()) ?? ''),
    );
    if (!open) {
      throw sourceErrors.conflict(SourceReason.DESIGN_LOCKED);
    }
  }

  /** Best effort after the commit: a file that stays is logged for cleanup. */
  private async deleteFiles(
    sourceId: string,
    keys: readonly string[],
  ): Promise<void> {
    let failed = 0;
    for (const key of keys) {
      try {
        await this.storage.deleteObject(key);
      } catch {
        failed += 1;
      }
    }
    if (failed > 0) {
      this.logger.warn(
        `${failed} file(s) of discarded source ${sourceId} were not deleted`,
      );
    }
  }
}
