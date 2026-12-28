import { ConflictException, Injectable } from '@nestjs/common';
import {
  UNCLAIMED_CASE_DECISIONS,
  UNCLAIMED_CASE_DISPOSITIONS,
  type UnclaimedCaseDecisionCode,
  type UnclaimedCaseDisposition,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  RecordUnclaimedDecision,
  UnclaimedCaseRepository,
} from '../application/unclaimed-case.repository';
import type {
  UnclaimedCaseRecord,
  UnclaimedDecisionRecord,
} from '../application/unclaimed-case.state';
import {
  deriveUnclaimedState,
  UNCLAIMED_REMINDER_EVENT_TYPES,
} from '../application/unclaimed-case.state';

const DECISION_PREFIX = 'UNCLAIMED_DECISION:';
const READY_TYPES = ['PICKUP_READY_EMAIL', 'DELIVERY_PICKUP_READY'];

interface EventRow {
  readonly id: string;
  readonly order_id: string;
  readonly event_type: string;
  readonly dedupe_key: string;
  readonly payload_json: Prisma.JsonValue;
  readonly processed_at: Date | null;
  readonly created_at: Date;
}

function object(value: Prisma.JsonValue): Prisma.JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function text(value: Prisma.JsonValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function date(value: Prisma.JsonValue | undefined): Date | undefined {
  const raw = text(value);
  const parsed = raw ? new Date(raw) : undefined;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : undefined;
}

function toDecision(row: EventRow): UnclaimedDecisionRecord | undefined {
  const payload = object(row.payload_json);
  const decision = text(payload.decision);
  const decidedBy = text(payload.actorUserId);
  const reason = text(payload.reason);
  if (
    !decision ||
    !decidedBy ||
    !reason ||
    !(UNCLAIMED_CASE_DECISIONS as readonly string[]).includes(decision)
  )
    return undefined;
  const disposition = text(payload.disposition);
  return {
    requestId: row.dedupe_key.slice(DECISION_PREFIX.length),
    orderId: row.order_id,
    decision: decision as UnclaimedCaseDecisionCode,
    reason,
    decidedAt: row.processed_at ?? row.created_at,
    decidedByUserId: decidedBy,
    extendedUntil: date(payload.extendedUntil),
    disposition:
      disposition &&
      (UNCLAIMED_CASE_DISPOSITIONS as readonly string[]).includes(disposition)
        ? (disposition as UnclaimedCaseDisposition)
        : undefined,
    cancellationRequestId: text(payload.cancellationRequestId),
    cancellationStatus: text(payload.cancellationStatus),
  };
}

@Injectable()
export class PrismaUnclaimedCaseRepository implements UnclaimedCaseRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async listCases() {
    return this.load();
  }

  async getCase(orderId: string) {
    return (await this.load(orderId))[0];
  }

  async recordDecision(input: RecordUnclaimedDecision) {
    const { decision } = input;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('unclaimed:' || ${decision.orderId}::uuid::text, 0))`;
      const key = DECISION_PREFIX + decision.requestId;
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      if (existing) {
        const stored =
          existing.order_id === decision.orderId && toDecision(existing);
        if (!stored) throw new ConflictException('UNCLAIMED_REQUEST_ID_IN_USE');
        return stored;
      }
      if (input.requireOpenAt) {
        const [record] = await this.build(tx, decision.orderId);
        if (
          !record ||
          deriveUnclaimedState(record, input.requireOpenAt) !== 'OPEN'
        )
          throw new ConflictException('UNCLAIMED_CASE_NOT_OPEN');
      }
      await tx.fulfillment_events.create({
        data: {
          order_id: decision.orderId,
          event_type: 'UNCLAIMED_DECISION',
          dedupe_key: key,
          payload_json: {
            decision: decision.decision,
            reason: decision.reason,
            actorUserId: decision.decidedByUserId,
            ...(decision.extendedUntil && {
              extendedUntil: decision.extendedUntil.toISOString(),
            }),
            ...(decision.disposition && { disposition: decision.disposition }),
            ...(decision.cancellationRequestId && {
              cancellationRequestId: decision.cancellationRequestId,
              cancellationStatus: decision.cancellationStatus,
            }),
          },
          processed_at: decision.decidedAt,
        },
      });
      const events: Prisma.fulfillment_eventsCreateManyInput[] = [];
      if (input.extensionReminderAt)
        events.push({
          order_id: decision.orderId,
          event_type: 'UNCLAIMED_EXTENSION_REMINDER',
          dedupe_key: 'UNCLAIMED_EXTENSION_REMINDER:' + decision.requestId,
          due_at: input.extensionReminderAt,
        });
      if (input.extensionReviewAt)
        events.push({
          order_id: decision.orderId,
          event_type: 'UNCLAIMED_EXTENSION_REVIEW',
          dedupe_key: 'UNCLAIMED_EXTENSION_REVIEW:' + decision.requestId,
          due_at: input.extensionReviewAt,
        });
      if (events.length)
        await tx.fulfillment_events.createMany({ data: events });
      return decision;
    });
  }

  private load(orderId?: string) {
    return this.build(this.prisma, orderId);
  }

  private async build(
    db: LegacyPrismaService | Prisma.TransactionClient,
    orderId?: string,
  ): Promise<UnclaimedCaseRecord[]> {
    const cases = await db.fulfillment_events.findMany({
      where: {
        event_type: 'PICKUP_MANAGER_CASE',
        processed_at: { not: null },
        ...(orderId && { order_id: orderId }),
      },
      select: { order_id: true, processed_at: true },
      orderBy: [{ processed_at: 'asc' }, { id: 'asc' }],
    });
    const ids = cases.map((row) => row.order_id);
    if (!ids.length) return [];
    const [events, handovers] = await Promise.all([
      db.fulfillment_events.findMany({
        where: {
          order_id: { in: ids },
          event_type: {
            in: [
              'UNCLAIMED_DECISION',
              'ORDER_CANCELLATION_STARTED',
              ...READY_TYPES,
              ...Object.keys(UNCLAIMED_REMINDER_EVENT_TYPES),
            ],
          },
        },
        orderBy: [
          { processed_at: 'asc' },
          { created_at: 'asc' },
          { id: 'asc' },
        ],
      }),
      db.handover_records.findMany({
        where: {
          order_id: { in: ids },
          claim_id: null,
          handover_scope: 'ORDER',
        },
        select: { order_id: true },
      }),
    ]);
    const handedOver = new Set(handovers.map((row) => row.order_id));
    return cases.flatMap((row) => {
      const mine = events.filter((event) => event.order_id === row.order_id);
      const readyEvents = mine
        .filter((event) => READY_TYPES.includes(event.event_type))
        .sort(
          (left, right) =>
            Number(left.event_type === 'DELIVERY_PICKUP_READY') -
            Number(right.event_type === 'DELIVERY_PICKUP_READY'),
        );
      const sentAt = date(object(readyEvents[0]?.payload_json ?? null).sentAt);
      return row.processed_at
        ? [
            {
              orderId: row.order_id,
              openedAt: row.processed_at,
              decisions: mine
                .filter((event) => event.event_type === 'UNCLAIMED_DECISION')
                .flatMap((event) => toDecision(event) ?? []),
              cancellationStarted: mine.some(
                (event) => event.event_type === 'ORDER_CANCELLATION_STARTED',
              ),
              handedOver: handedOver.has(row.order_id),
              storeHeld: mine.some(
                (event) => event.event_type === 'DELIVERY_PICKUP_READY',
              ),
              readyEmailSentAt: sentAt?.toISOString(),
              reminders: mine.flatMap((event) => {
                const type = UNCLAIMED_REMINDER_EVENT_TYPES[event.event_type];
                return type && event.processed_at
                  ? [{ type, sentAt: event.processed_at }]
                  : [];
              }),
            },
          ]
        : [];
    });
  }
}
