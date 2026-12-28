import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { Prisma } from '../../../../../generated/legacy/client';
import type {
  OrderSourceRecord,
  OrderSourcesRepository,
  RetryFingerprintOutcome,
  SourceProcessingRecord,
} from '../application/order-sources.repository';
import { QUEUE_UNAVAILABLE_FAILURE_CODE } from '../../shared/source-processing/source-processing.constants';

@Injectable()
export class PrismaOrderSourcesRepository implements OrderSourcesRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  retryFailedFingerprint(
    sourceId: string,
    limit: number,
  ): Promise<RetryFingerprintOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.personalization_sources.findFirst({
        where: { id: sourceId, status: { not: 'DELETED' } },
        select: { capture_sessions: { select: { consent_id: true } } },
      });
      if (found === null) {
        return { kind: 'NOT_FOUND' };
      }
      const consentId = found.capture_sessions?.consent_id;
      if (consentId === undefined) {
        return { kind: 'NOT_RETRYABLE' };
      }
      // Same key as createSession, so a retry and a new capture cannot interleave.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`capture-consent:${consentId}`}, 0))`;

      const source = await tx.personalization_sources.findUniqueOrThrow({
        where: { id: sourceId },
        select: {
          source_type: true,
          status: true,
          raw_asset_key: true,
          metadata_json: true,
          source_bindings: {
            where: { released_at: null },
            select: { id: true },
          },
        },
      });
      // No active binding = a newer capture replaced this source.
      if (
        source.source_type !== 'FINGERPRINT' ||
        source.status !== 'PROCESSING_FAILED' ||
        source.raw_asset_key === null ||
        source.source_bindings.length === 0
      ) {
        return { kind: 'NOT_RETRYABLE' };
      }
      const consent = await tx.consents.findUnique({
        where: { id: consentId },
        select: { status: true },
      });
      if (consent === null || consent.status !== 'ACCEPTED') {
        return { kind: 'CONSENT_NOT_ACCEPTED' };
      }
      const open = await tx.capture_sessions.findFirst({
        where: {
          consent_id: consentId,
          status: { in: ['CREATED', 'IN_PROGRESS'] },
        },
        select: { id: true },
      });
      if (open !== null) {
        return { kind: 'CAPTURE_SESSION_OPEN' };
      }

      const metadata: Record<string, unknown> =
        typeof source.metadata_json === 'object' &&
        source.metadata_json !== null &&
        !Array.isArray(source.metadata_json)
          ? { ...(source.metadata_json as Record<string, unknown>) }
          : {};
      const retries =
        typeof metadata.fingerprintRetryCount === 'number'
          ? metadata.fingerprintRetryCount
          : 0;
      const neverQueued =
        metadata.failureCode === QUEUE_UNAVAILABLE_FAILURE_CODE;
      if (!neverQueued && retries >= limit) {
        return { kind: 'LIMIT_REACHED' };
      }
      const revision =
        (typeof metadata.revision === 'number' ? metadata.revision : 0) + 1;
      delete metadata.failureCode;
      delete metadata.failedAt;
      delete metadata.processingStartedAt;
      metadata.revision = revision;
      metadata.fingerprintRetryCount = neverQueued ? retries : retries + 1;

      const updated = await tx.personalization_sources.updateMany({
        where: { id: sourceId, status: 'PROCESSING_FAILED' },
        data: {
          status: 'ACCEPTED',
          metadata_json: metadata as Prisma.InputJsonValue,
        },
      });
      return updated.count === 1
        ? { kind: 'QUEUED', revision }
        : { kind: 'NOT_RETRYABLE' };
    });
  }

  async listForOrder(
    orderId: string,
    ownerCustomerIdentityId: string,
  ): Promise<OrderSourceRecord[]> {
    const activeBinding = { order_id: orderId, released_at: null };
    const rows = await this.prisma.personalization_sources.findMany({
      where: {
        owner_customer_identity_id: ownerCustomerIdentityId,
        status: { not: 'DELETED' },
        OR: [
          { consents: { some: { order_id: orderId } } },
          { source_bindings: { some: activeBinding } },
        ],
      },
      select: {
        id: true,
        source_type: true,
        status: true,
        accepted_at: true,
        metadata_json: true,
        source_bindings: {
          where: activeBinding,
          select: { ring_item_id: true, binding_mode: true },
          orderBy: { ring_item_id: 'asc' },
        },
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      sourceId: row.id,
      sourceType: row.source_type,
      status: row.status,
      failureCode: readFailureCode(row.metadata_json),
      acceptedAt: row.accepted_at,
      ringItemIds: row.source_bindings.map((binding) => binding.ring_item_id),
      bindingMode: row.source_bindings[0]?.binding_mode,
    }));
  }

  async findProcessing(
    sourceId: string,
    ownerCustomerIdentityId: string,
  ): Promise<SourceProcessingRecord | undefined> {
    const row = await this.prisma.personalization_sources.findFirst({
      where: {
        id: sourceId,
        owner_customer_identity_id: ownerCustomerIdentityId,
        status: { not: 'DELETED' },
      },
      select: {
        id: true,
        source_type: true,
        status: true,
        metadata_json: true,
      },
    });
    if (row === null) {
      return undefined;
    }
    const finishedKey =
      row.status === 'PROCESSING_FAILED' ? 'failedAt' : 'processedAt';
    return {
      sourceId: row.id,
      sourceType: row.source_type,
      status: row.status,
      failureCode: readFailureCode(row.metadata_json),
      startedAt: readDate(row.metadata_json, 'processingStartedAt'),
      finishedAt:
        row.status === 'READY' || row.status === 'PROCESSING_FAILED'
          ? readDate(row.metadata_json, finishedKey)
          : undefined,
    };
  }
}

function readDate(metadata: unknown, key: string): Date | undefined {
  if (typeof metadata !== 'object' || metadata === null) {
    return undefined;
  }
  const value = (metadata as Record<string, unknown>)[key];
  if (typeof value !== 'string') {
    return undefined;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function readFailureCode(metadata: unknown): string | undefined {
  if (typeof metadata !== 'object' || metadata === null) {
    return undefined;
  }
  const value = (metadata as Record<string, unknown>).failureCode;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
