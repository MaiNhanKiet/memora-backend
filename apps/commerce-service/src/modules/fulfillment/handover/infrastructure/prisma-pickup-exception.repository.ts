import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PickupRingIssue } from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import type {
  PickupExceptionRepository,
  ReportPickupException,
  StoredPickupException,
} from '../application/pickup-exception.repository';
import { openHandoverRecovery } from './handover-recovery-events';

const PICKUP_EXCEPTION = 'PICKUP_EXCEPTION';
const EVIDENCE_URL_SECONDS = 300;

type EventRow = {
  id: string;
  order_id: string;
  payload_json: Prisma.JsonValue;
  created_at: Date;
};

function dedupeKey(orderId: string, requestId: string) {
  return `pickup-exception:${orderId}:${requestId}`;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

@Injectable()
export class PrismaPickupExceptionRepository implements PickupExceptionRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async findByRequest(orderId: string, requestId: string) {
    const row = await this.prisma.fulfillment_events.findUnique({
      where: { dedupe_key: dedupeKey(orderId, requestId) },
    });
    return row ? this.toStored(this.prisma, row) : undefined;
  }

  async report(input: ReportPickupException) {
    // Object storage is not transactional: the key is fixed by the request and
    // the photo checksum, so a retry overwrites the same object.
    const photo = input.evidence;
    const evidence = photo && {
      key: [
        'fulfillment',
        'pickup-evidence',
        input.orderId,
        input.requestId,
        photo.checksum,
      ].join('/'),
      contentType: photo.contentType,
      checksum: photo.checksum,
    };
    if (photo && evidence)
      await this.storage.putObject(
        evidence.key,
        photo.bytes,
        evidence.checksum,
        evidence.contentType,
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${input.orderId}::uuid::text, 0))`;
      const key = dedupeKey(input.orderId, input.requestId);
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      if (existing)
        return { saved: await this.toStored(tx, existing), created: false };
      if (
        await tx.fulfillment_events.findFirst({
          where: {
            order_id: input.orderId,
            event_type: 'ORDER_CANCELLATION_STARTED',
          },
          select: { id: true },
        })
      )
        throw new ConflictException('ORDER_CANCELLATION_IN_PROGRESS');
      const now = new Date();
      const reportId = randomUUID();
      const recovery = await openHandoverRecovery(tx, {
        orderId: input.orderId,
        actorId: input.actorId,
        note: input.note,
        ringItemIds: input.ringItemIds,
        reportId,
        now,
        scope: { source: 'PICKUP', pickupExceptionId: reportId },
        errors: {
          alreadyOpen: 'RING_EXCEPTION_ALREADY_OPEN',
          handedOver: 'HANDOVER_ALREADY_COMPLETED',
          missingLock: 'CONFIRMED_RING_VERSIONS_MISSING',
          ringNotInOrder: 'RING_NOT_IN_ORDER',
          ringNotPassed: 'RING_FINAL_QC_NOT_CURRENT',
        },
      });
      const row = await tx.fulfillment_events.create({
        data: {
          id: reportId,
          order_id: input.orderId,
          event_type: PICKUP_EXCEPTION,
          dedupe_key: key,
          created_at: now,
          // A record, not a job: the open recovery event blocks the handover.
          processed_at: now,
          payload_json: {
            requestId: input.requestId,
            issueCode: input.issueCode,
            ringItemIds: [...input.ringItemIds],
            note: input.note,
            reportedByUserId: input.actorId,
            evidenceChecksum: evidence?.checksum ?? null,
            ...(evidence && { evidence }),
            recoveryId: recovery.recoveryId,
            productionExceptionIds: recovery.productionExceptionIds,
            revokedSessionIds: recovery.revokedSessionIds,
          },
        },
      });
      return { saved: await this.toStored(tx, row), created: true };
    });
  }

  async get(orderId: string, exceptionId: string) {
    const row = await this.prisma.fulfillment_events.findFirst({
      where: {
        id: exceptionId,
        order_id: orderId,
        event_type: PICKUP_EXCEPTION,
      },
    });
    return row ? this.toStored(this.prisma, row) : undefined;
  }

  async list(orderId: string, openOnly: boolean) {
    const rows = await this.prisma.fulfillment_events.findMany({
      where: { order_id: orderId, event_type: PICKUP_EXCEPTION },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    const stored = await Promise.all(
      rows.map((row) => this.toStored(this.prisma, row)),
    );
    return openOnly
      ? stored.filter(({ recoveryOpen }) => recoveryOpen)
      : stored;
  }

  async signEvidence(key: string, contentType: string) {
    const signed = await this.storage
      .presignGet(key, { contentType, expiresInSeconds: EVIDENCE_URL_SECONDS })
      .catch(() => undefined);
    return signed?.url;
  }

  private async toStored(
    db: Prisma.TransactionClient | LegacyPrismaService,
    row: EventRow,
  ): Promise<StoredPickupException> {
    const payload =
      row.payload_json &&
      typeof row.payload_json === 'object' &&
      !Array.isArray(row.payload_json)
        ? row.payload_json
        : {};
    const evidence =
      payload.evidence &&
      typeof payload.evidence === 'object' &&
      !Array.isArray(payload.evidence)
        ? payload.evidence
        : undefined;
    const recoveryId =
      typeof payload.recoveryId === 'string' ? payload.recoveryId : '';
    const recovery = recoveryId
      ? await db.fulfillment_events.findUnique({
          where: { id: recoveryId },
          select: { processed_at: true },
        })
      : null;
    return {
      id: row.id,
      orderId: row.order_id,
      issueCode: payload.issueCode as PickupRingIssue,
      ringItemIds: strings(payload.ringItemIds),
      note: typeof payload.note === 'string' ? payload.note : '',
      evidenceChecksum:
        typeof payload.evidenceChecksum === 'string'
          ? payload.evidenceChecksum
          : undefined,
      evidenceKey: typeof evidence?.key === 'string' ? evidence.key : undefined,
      evidenceContentType:
        typeof evidence?.contentType === 'string'
          ? evidence.contentType
          : undefined,
      recoveryId,
      productionExceptionIds: strings(payload.productionExceptionIds),
      revokedSessionIds: strings(payload.revokedSessionIds),
      reportedByUserId:
        typeof payload.reportedByUserId === 'string'
          ? payload.reportedByUserId
          : '',
      reportedAt: row.created_at,
      recoveryOpen: Boolean(recovery && !recovery.processed_at),
    };
  }
}
