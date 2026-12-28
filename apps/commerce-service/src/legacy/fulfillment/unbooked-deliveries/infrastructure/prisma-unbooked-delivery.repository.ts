import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  UNBOOKED_DELIVERY_CASE_NOT_FOUND,
  UNBOOKED_DELIVERY_NOTE_CONFLICT,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  bookingClockSeconds,
  bookingHistorySteps,
  isBookingClockOverdue,
  replayBookingClock,
  type BookingHistoryEntry,
} from '../../shared/booking-clock/booking-clock';
import {
  toBookingClockColumns,
  toBookingClockState,
  type BookingClockRow,
} from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import type {
  UnbookedClockBackfill,
  UnbookedDeliveryCase,
  UnbookedDeliveryNote,
  UnbookedDeliveryRepository,
} from '../application/unbooked-delivery.repository';

/** Events of the clock emails, processed by the pickup notification worker. */
export const DELIVERY_UNBOOKED_ESCALATION = 'DELIVERY_UNBOOKED_ESCALATION';
export const DELIVERY_UNBOOKED_SUMMARY = 'DELIVERY_UNBOOKED_SUMMARY';
const DELIVERY_UNBOOKED_NOTE = 'DELIVERY_UNBOOKED_NOTE';

interface CaseRow extends BookingClockRow {
  readonly escalated_at: Date;
  readonly manager_note: string | null;
  readonly manager_note_at: Date | null;
  readonly manager_note_by_user_id: string | null;
}

const CASE_COLUMNS = {
  order_id: true,
  started_at: true,
  accumulated_seconds: true,
  running_since: true,
  paused_reason: true,
  ended_at: true,
  escalated_at: true,
  manager_note: true,
  manager_note_at: true,
  manager_note_by_user_id: true,
} as const satisfies Prisma.delivery_booking_clocksSelect;

/** An open case: flagged, not ended, and the order is not being cancelled. */
function openCases(): Prisma.Sql {
  return Prisma.sql`
    clock.escalated_at IS NOT NULL AND clock.ended_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM fulfillment.fulfillment_events cancellation
      WHERE cancellation.order_id = clock.order_id AND cancellation.event_type = 'ORDER_CANCELLATION_STARTED'
    )
  `;
}

function toCase(
  row: CaseRow,
  lastBooking?: UnbookedDeliveryCase['lastBooking'],
): UnbookedDeliveryCase {
  return {
    orderId: row.order_id,
    clock: toBookingClockState(row),
    escalatedAt: row.escalated_at,
    managerNote: row.manager_note ?? undefined,
    managerNoteAt: row.manager_note_at ?? undefined,
    managerNoteByUserId: row.manager_note_by_user_id ?? undefined,
    lastBooking,
  };
}

@Injectable()
export class PrismaUnbookedDeliveryRepository implements UnbookedDeliveryRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async listOverdue(page: number, limit: number) {
    const [rows, [count]] = await Promise.all([
      this.prisma.$queryRaw<CaseRow[]>`
        SELECT clock.order_id, clock.started_at, clock.accumulated_seconds, clock.running_since,
          clock.paused_reason, clock.ended_at, clock.escalated_at, clock.manager_note,
          clock.manager_note_at, clock.manager_note_by_user_id
        FROM fulfillment.delivery_booking_clocks clock
        WHERE ${openCases()}
        ORDER BY clock.escalated_at, clock.order_id
        LIMIT ${limit}::int OFFSET ${(page - 1) * limit}::int
      `,
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT COUNT(*)::int AS total FROM fulfillment.delivery_booking_clocks clock
        WHERE ${openCases()}
      `,
    ]);
    const bookings = await this.readLastBookings(
      this.prisma,
      rows.map(({ order_id }) => order_id),
    );
    return {
      items: rows.map((row) => toCase(row, bookings.get(row.order_id))),
      total: count?.total ?? 0,
    };
  }

  recordNote(input: UnbookedDeliveryNote) {
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<CaseRow[]>`
        SELECT order_id, started_at, accumulated_seconds, running_since, paused_reason, ended_at,
          escalated_at, manager_note, manager_note_at, manager_note_by_user_id
        FROM fulfillment.delivery_booking_clocks
        WHERE order_id = ${input.orderId}::uuid AND escalated_at IS NOT NULL FOR UPDATE
      `;
      if (!row) throw new NotFoundException(UNBOOKED_DELIVERY_CASE_NOT_FOUND);
      const dedupeKey = 'delivery-unbooked-note:' + input.requestId;
      const previous = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
        select: { payload_json: true },
      });
      const bookings = await this.readLastBookings(tx, [input.orderId]);
      if (previous) {
        const saved = previous.payload_json;
        if (
          !saved ||
          typeof saved !== 'object' ||
          Array.isArray(saved) ||
          saved.orderId !== input.orderId ||
          saved.note !== input.note ||
          saved.actorId !== input.actorId
        )
          throw new ConflictException(UNBOOKED_DELIVERY_NOTE_CONFLICT);
        return toCase(row, bookings.get(input.orderId));
      }
      const updated = await tx.delivery_booking_clocks.update({
        where: { order_id: input.orderId },
        data: {
          manager_note: input.note,
          manager_note_at: input.now,
          manager_note_by_user_id: input.actorId,
          updated_at: input.now,
        },
        select: CASE_COLUMNS,
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: input.orderId,
          event_type: DELIVERY_UNBOOKED_NOTE,
          dedupe_key: dedupeKey,
          created_at: input.now,
          processed_at: input.now,
          payload_json: {
            requestId: input.requestId,
            orderId: input.orderId,
            note: input.note,
            actorId: input.actorId,
          },
        },
      });
      return toCase(
        { ...updated, escalated_at: updated.escalated_at ?? input.now },
        bookings.get(input.orderId),
      );
    });
  }

  backfill(now: Date): Promise<UnbookedClockBackfill> {
    return this.prisma.$transaction(
      async (tx) => {
        // One backfill at a time, so a run's summary covers exactly the clocks it created.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('fulfillment:booking-clock-backfill', 0))`;
        // Home-delivery orders whose "QC passed, please book" email was sent, still waiting:
        // no clock yet, not handed over, not switched to Store pickup, not being cancelled.
        const candidates = await tx.$queryRaw<
          { orderId: string; sentAt: Date }[]
        >`
          SELECT marker.order_id AS "orderId", (ready.payload_json->>'sentAt')::timestamptz AS "sentAt"
          FROM fulfillment.fulfillment_events marker
          JOIN fulfillment.fulfillment_events ready
            ON ready.dedupe_key = 'PICKUP_READY_EMAIL:' || marker.order_id::text
            AND ready.processed_at IS NOT NULL AND ready.payload_json->>'sentAt' IS NOT NULL
          WHERE marker.event_type = 'DELIVERY_DATE_CONTACT_DUE'
            AND NOT EXISTS (
              SELECT 1 FROM fulfillment.delivery_booking_clocks clock WHERE clock.order_id = marker.order_id
            )
            AND NOT EXISTS (
              SELECT 1 FROM fulfillment.appointments slot
              WHERE slot.order_id = marker.order_id AND slot.mode = 'DELIVERY' AND slot.status = 'COMPLETED'
            )
            AND NOT EXISTS (
              SELECT 1 FROM fulfillment.handover_records receipt
              WHERE receipt.order_id = marker.order_id AND receipt.claim_id IS NULL AND receipt.handover_scope = 'ORDER'
            )
            AND NOT EXISTS (
              SELECT 1 FROM fulfillment.fulfillment_events closed
              WHERE closed.order_id = marker.order_id
                AND closed.event_type IN ('DELIVERY_PICKUP_PENDING', 'ORDER_CANCELLATION_STARTED')
            )
          ORDER BY marker.order_id
        `;
        if (!candidates.length) return { created: 0, flagged: 0 };
        const history = await tx.$queryRaw<
          {
            orderId: string;
            bookedAt: Date;
            releasedAt: Date | null;
            unscheduledAt: Date | null;
          }[]
        >`
          SELECT slot.order_id AS "orderId", slot.created_at AS "bookedAt",
            COALESCE(cutoff.processed_at, declined.created_at) AS "releasedAt",
            unscheduled.created_at AS "unscheduledAt"
          FROM fulfillment.appointments slot
          LEFT JOIN fulfillment.fulfillment_events cutoff
            ON cutoff.dedupe_key = 'DELIVERY_PAYMENT_CUTOFF:' || slot.id::text
            AND cutoff.processed_at IS NOT NULL AND cutoff.payload_json->>'outcome' = 'UNPAID_AT_CUTOFF'
          -- 04b: a NOT_AVAILABLE answer that removed the booking resumes the clock like a release.
          LEFT JOIN LATERAL (
            SELECT event.created_at FROM fulfillment.fulfillment_events event
            WHERE event.order_id = slot.order_id AND event.event_type = 'DELIVERY_WINDOW_RESPONSE'
              AND event.appointment_id = slot.id AND event.payload_json->>'deliveryUnscheduled' = 'true'
            ORDER BY event.created_at LIMIT 1
          ) declined ON true
          LEFT JOIN LATERAL (
            SELECT event.created_at FROM fulfillment.fulfillment_events event
            WHERE event.order_id = slot.order_id AND event.event_type = 'DELIVERY_UNSCHEDULED_BY_STORE'
              AND event.payload_json->>'appointmentId' = slot.id::text
            ORDER BY event.created_at LIMIT 1
          ) unscheduled ON true
          WHERE slot.mode = 'DELIVERY'
            AND slot.order_id = ANY(${candidates.map(({ orderId }) => orderId)}::uuid[])
        `;
        const byOrder = new Map<string, BookingHistoryEntry[]>();
        for (const entry of history)
          byOrder.set(entry.orderId, [
            ...(byOrder.get(entry.orderId) ?? []),
            {
              bookedAt: entry.bookedAt,
              releasedAt: entry.releasedAt ?? undefined,
              unscheduledAt: entry.unscheduledAt ?? undefined,
            },
          ]);
        const rows = candidates
          .filter(({ sentAt }) => Number.isFinite(sentAt.getTime()))
          .map(({ orderId, sentAt }) => {
            const state = replayBookingClock(
              sentAt,
              bookingHistorySteps(byOrder.get(orderId) ?? []),
            );
            return {
              orderId,
              state,
              overdue: isBookingClockOverdue(state, now),
            };
          });
        await tx.delivery_booking_clocks.createMany({
          data: rows.map(({ orderId, state, overdue }) => ({
            order_id: orderId,
            ...toBookingClockColumns(state),
            escalated_at: overdue ? now : null,
            source: 'BACKFILL',
            updated_at: now,
          })),
          skipDuplicates: true,
        });
        const flagged = rows.filter(({ overdue }) => overdue);
        if (flagged.length)
          await tx.fulfillment_events.create({
            data: {
              order_id: flagged[0].orderId,
              event_type: DELIVERY_UNBOOKED_SUMMARY,
              dedupe_key: DELIVERY_UNBOOKED_SUMMARY + ':' + now.toISOString(),
              created_at: now,
              due_at: now,
              payload_json: {
                orderCount: flagged.length,
                orderIds: flagged.map(({ orderId }) => orderId),
              },
            },
          });
        return { created: rows.length, flagged: flagged.length };
      },
      { timeout: 30_000 },
    );
  }

  escalate(now: Date): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const open = await tx.$queryRaw<BookingClockRow[]>`
        SELECT clock.order_id, clock.started_at, clock.accumulated_seconds, clock.running_since,
          clock.paused_reason, clock.ended_at
        FROM fulfillment.delivery_booking_clocks clock
        WHERE clock.escalated_at IS NULL AND clock.ended_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM fulfillment.fulfillment_events cancellation
            WHERE cancellation.order_id = clock.order_id AND cancellation.event_type = 'ORDER_CANCELLATION_STARTED'
          )
        FOR UPDATE OF clock SKIP LOCKED
      `;
      const due = open
        .map((row) => ({ row, state: toBookingClockState(row) }))
        .filter(({ state }) => isBookingClockOverdue(state, now));
      if (!due.length) return 0;
      await tx.delivery_booking_clocks.updateMany({
        where: {
          order_id: { in: due.map(({ row }) => row.order_id) },
          escalated_at: null,
        },
        data: { escalated_at: now, updated_at: now },
      });
      await tx.fulfillment_events.createMany({
        data: due.map(({ row, state }) => ({
          order_id: row.order_id,
          event_type: DELIVERY_UNBOOKED_ESCALATION,
          // One Manager email per order, ever.
          dedupe_key: DELIVERY_UNBOOKED_ESCALATION + ':' + row.order_id,
          created_at: now,
          due_at: now,
          payload_json: {
            waitingDays: Math.floor(bookingClockSeconds(state, now) / 86_400),
          },
        })),
        skipDuplicates: true,
      });
      return due.length;
    });
  }

  private async readLastBookings(
    db: Pick<Prisma.TransactionClient, 'appointments'>,
    orderIds: readonly string[],
  ) {
    if (!orderIds.length)
      return new Map<string, UnbookedDeliveryCase['lastBooking']>();
    const rows = await db.appointments.findMany({
      where: { order_id: { in: [...orderIds] }, mode: 'DELIVERY' },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      distinct: ['order_id'],
      select: {
        id: true,
        order_id: true,
        scheduled_date: true,
        status: true,
        created_at: true,
      },
    });
    return new Map(
      rows.map((row) => [
        row.order_id,
        {
          appointmentId: row.id,
          date: row.scheduled_date.toISOString().slice(0, 10),
          status: row.status,
          bookedAt: row.created_at,
        },
      ]),
    );
  }
}
