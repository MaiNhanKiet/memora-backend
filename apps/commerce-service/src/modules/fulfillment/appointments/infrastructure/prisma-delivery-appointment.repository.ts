import { ConflictException, Inject, Injectable } from '@nestjs/common';
import {
  APPOINTMENT_CANCELLED_BY_CUSTOMER,
  DELIVERY_DECLINE_LIMIT_REACHED,
  WINDOW_NOTICE_CHANGED,
  type DeliveryAppointment,
  type DeliveryChangeAddress,
  type DeliveryFollowUp,
  type DeliveryFollowUpOutcome,
  type DeliveryWindowResponse,
} from '@app/contracts';
import {
  type appointments,
  Prisma,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  DeliveryAppointmentRepository,
  DeliveryFollowUpAction,
  DeliveryWindowResponseAction,
  ScheduleDeliveryAppointment,
} from '../application/delivery-appointment.repository';
import {
  DELIVERY_FEASIBILITY,
  readDeliveryPoint,
  type DeliveryFeasibility,
} from '../application/delivery-feasibility.port';
import {
  bookableCapacity,
  capacityRatioPercent,
} from '../../shared/operational-settings/operational-settings';
import {
  FIRST_DELIVERY_ATTEMPT_NO,
  declinesRemaining,
  isRedeliveryAttempt,
  reachesDeclineLimit,
} from '../../shared/delivery-attempts/delivery-attempts';
import {
  DELIVERY_WINDOW_RESPONSE,
  countDeliveryDeclines,
} from '../../shared/delivery-attempts/infrastructure/read-delivery-declines';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import { isWindowResponseOpen } from '../../shared/delivery-window/delivery-window-deadline';
import {
  findOpenDeliveryAttempt,
  removeDeliveryBooking,
} from '../../shared/delivery-booking/infrastructure/remove-delivery-booking';
import {
  canChangeDeliveryBooking,
  deliveryBookingCutoff,
  deliveryHoldDeadline,
  deliveryHoldReminderAt,
  deliveryHoldStart,
} from '../domain/delivery-hold-policy';

/** The booking's payment gate (DELIVERY_PAYMENT_CUTOFF) was settled as paid in time. */
async function isPaymentGatePaid(
  client: Pick<Prisma.TransactionClient, 'fulfillment_events'>,
  appointmentId: string,
): Promise<boolean> {
  const gate = await client.fulfillment_events.findUnique({
    where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointmentId },
    select: { processed_at: true, payload_json: true },
  });
  const payload = gate?.payload_json;
  return Boolean(
    gate?.processed_at &&
    payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    payload.outcome === 'PAID_IN_TIME',
  );
}

/** Time window of the latest sent D-1 reminder of this appointment, as the notice stored it. */
async function findSentTimeWindow(
  client: Pick<Prisma.TransactionClient, 'fulfillment_events'>,
  appointmentId: string,
): Promise<string | undefined> {
  const event = await client.fulfillment_events.findFirst({
    where: {
      appointment_id: appointmentId,
      event_type: 'DELIVERY_REMINDER_D1',
      processed_at: { not: null },
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { payload_json: true },
  });
  const payload = event?.payload_json;
  return payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    typeof payload.timeWindow === 'string' &&
    payload.timeWindow.length > 0
    ? payload.timeWindow
    : undefined;
}

function jsonObject(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/** Trip statuses whose stops still carry their D-1 window (a cancelled trip removed them). */
const LIVE_TRIP_STATUSES = ['DRAFT', 'PUBLISHED', 'IN_PROGRESS'];

export interface CurrentWindowNotice {
  /** Id of the DELIVERY_REMINDER_D1 event: stable across email retries of the same notice. */
  readonly id: string;
  readonly timeWindow?: string;
}

/**
 * 04 (decision 10/12/2026): the D-1 window notice the customer can answer for this appointment.
 * It is the newest DELIVERY_REMINDER_D1 of the appointment whose trip stop is still on a live trip
 * and that was sent at least once: sent, ended FAILED, or re-queued after a failure (the retry
 * reuses the same event, so its id does not change). A cancelled and re-planned trip queues a new
 * notice on the new stop, which replaces the old one.
 */
export async function findCurrentWindowNotice(
  client: Pick<
    Prisma.TransactionClient,
    'fulfillment_events' | 'delivery_trip_stops'
  >,
  appointmentId: string,
): Promise<CurrentWindowNotice | undefined> {
  const notices = await client.fulfillment_events.findMany({
    where: {
      appointment_id: appointmentId,
      event_type: 'DELIVERY_REMINDER_D1',
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true, payload_json: true },
  });
  const issued = notices.flatMap(({ id, payload_json }) => {
    const payload = jsonObject(payload_json);
    return payload &&
      typeof payload.stopId === 'string' &&
      (typeof payload.sentAt === 'string' ||
        payload.emailFailed === true ||
        typeof payload.noticeAttempt === 'number')
      ? [
          {
            id,
            stopId: payload.stopId,
            timeWindow:
              typeof payload.timeWindow === 'string' && payload.timeWindow
                ? payload.timeWindow
                : undefined,
          },
        ]
      : [];
  });
  if (!issued.length) return undefined;
  const stops = await client.delivery_trip_stops.findMany({
    where: {
      id: { in: [...new Set(issued.map(({ stopId }) => stopId))] },
      removed_at: null,
      trip: { status: { in: LIVE_TRIP_STATUSES } },
    },
    select: { id: true },
  });
  const live = new Set(stops.map(({ id }) => id));
  const notice = issued.find(({ stopId }) => live.has(stopId));
  return notice && { id: notice.id, timeWindow: notice.timeWindow };
}

/** The decline part of a saved window answer (04b), for a replay. */
function readDeclineOutcome(
  saved: Prisma.JsonObject,
): Partial<DeliveryWindowResponse> {
  if (saved.response !== 'NOT_AVAILABLE') return {};
  if (saved.deliveryUnscheduled !== true) return { deliveryUnscheduled: false };
  const declines =
    typeof saved.declineCount === 'number' ? saved.declineCount : 0;
  return {
    deliveryUnscheduled: true,
    declinesRemaining: declinesRemaining(declines),
    homeDeliveryClosed: saved.homeDeliveryClosed === true,
  };
}

interface DeclineOutcome {
  readonly deliveryUnscheduled: boolean;
  readonly declineCount?: number;
  readonly homeDeliveryClosed?: boolean;
  readonly deliveryId?: string;
  readonly tripId?: string;
}

function toAppointment(row: appointments): DeliveryAppointment {
  const point = readDeliveryPoint(row.delivery_snapshot_json);
  if (!row.payment_deadline_at || !point) {
    throw new ConflictException(
      'Delivery appointment is missing its confirmed location',
    );
  }
  return {
    appointmentId: row.id,
    date: row.scheduled_date.toISOString().slice(0, 10),
    status: row.status,
    paymentDeadlineAt: row.payment_deadline_at.toISOString(),
    ...point,
  };
}

function readRedeliveryAddress(
  value: Prisma.JsonValue,
): DeliveryChangeAddress | undefined {
  const point = readDeliveryPoint(value);
  if (!point || typeof value !== 'object' || Array.isArray(value) || !value)
    return undefined;
  const { street, city, ward, district, wardCode } = value;
  if (typeof street !== 'string' || typeof city !== 'string') return undefined;
  return {
    ...point,
    street,
    city,
    ward: typeof ward === 'string' ? ward : undefined,
    district: typeof district === 'string' ? district : undefined,
    wardCode: typeof wardCode === 'string' ? wardCode : undefined,
  };
}

interface FollowUpRow {
  order_id: string;
  due_at: Date;
  last_contact_at: Date | null;
  last_outcome: DeliveryFollowUpOutcome | null;
}

@Injectable()
export class PrismaDeliveryAppointmentRepository implements DeliveryAppointmentRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    @Inject(DELIVERY_FEASIBILITY)
    private readonly routes: DeliveryFeasibility,
    private readonly clock: BookingClockRecorder,
  ) {}

  async orderSchedule(orderId: string) {
    const [appointment, latest] = await Promise.all([
      this.prisma.appointments.findFirst({
        where: { order_id: orderId, mode: 'DELIVERY', status: 'SCHEDULED' },
      }),
      this.prisma.deliveries.findFirst({
        where: { order_id: orderId, claim_id: null },
        orderBy: { attempt_no: 'desc' },
        select: {
          id: true,
          attempt_no: true,
          adjustment_amount: true,
          address_snapshot_json: true,
          status: true,
        },
      }),
    ]);
    const bookable =
      latest &&
      [
        'CREATED',
        'ASSIGNED',
        'READY_FOR_PICKUP',
        'PICKED_UP',
        'OUT_FOR_DELIVERY',
      ].includes(latest.status);
    const invitation = bookable
      ? await this.prisma.fulfillment_events.findFirst({
          where: {
            delivery_id: latest.id,
            event_type: 'DELIVERY_REBOOK_EMAIL',
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          select: { payload_json: true, processed_at: true },
        })
      : undefined;
    // A redelivery the Manager opened is attempt 2 or later (B10: a MEMORA-fault failure that
    // does not count still gets a new attempt, with no fee).
    const redelivery =
      bookable && (isRedeliveryAttempt(latest.attempt_no) || invitation)
        ? {
            id: latest.id,
            rebookReason: isRedeliveryAttempt(latest.attempt_no)
              ? ('CUSTOMER_REDELIVERY' as const)
              : ('OPERATIONAL' as const),
            amountDue: isRedeliveryAttempt(latest.attempt_no)
              ? latest.adjustment_amount.toNumber()
              : undefined,
            address: readRedeliveryAddress(latest.address_snapshot_json),
          }
        : undefined;
    const message =
      latest &&
      ['RETURNED_TO_STORE', 'DELIVERY_FAILED', 'RETURN_TO_STORE'].includes(
        latest.status,
      )
        ? undefined
        : redelivery
          ? invitation
          : await this.prisma.fulfillment_events.findUnique({
              where: { dedupe_key: 'PICKUP_READY_EMAIL:' + orderId },
              select: { payload_json: true, processed_at: true },
            });
    const payload = message?.payload_json;
    const sentAt =
      message?.processed_at &&
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      typeof payload.sentAt === 'string'
        ? new Date(payload.sentAt)
        : undefined;
    return {
      appointment: appointment
        ? {
            ...toAppointment(appointment),
            timeWindow: await findSentTimeWindow(this.prisma, appointment.id),
            windowNoticeId: (
              await findCurrentWindowNotice(this.prisma, appointment.id)
            )?.id,
            ...(await this.describeCurrentEta(appointment.id, latest?.id)),
          }
        : undefined,
      redelivery,
      readyEmailSentAt:
        sentAt && Number.isFinite(sentAt.getTime()) ? sentAt : undefined,
    };
  }

  private async describeCurrentEta(appointmentId: string, deliveryId?: string) {
    if (!deliveryId) return undefined;
    const [eta] = await this.prisma.$queryRaw<
      { estimatedArrivalAt: string; updatedAt: Date }[]
    >`
      SELECT estimate.payload_json->>'estimatedArrivalAt' AS "estimatedArrivalAt", estimate.created_at AS "updatedAt"
      FROM fulfillment.delivery_trip_stops stop
      JOIN fulfillment.delivery_trips trip ON trip.id = stop.trip_id AND trip.status = 'IN_PROGRESS'
      JOIN fulfillment.deliveries delivery ON delivery.id = stop.delivery_id AND delivery.status = 'OUT_FOR_DELIVERY'
      JOIN LATERAL (
        SELECT id FROM fulfillment.fulfillment_events
        WHERE event_type = 'DELIVERY_ETA_RECALCULATE' AND payload_json->>'tripId' = trip.id::text
        ORDER BY created_at DESC, id DESC LIMIT 1
      ) source ON TRUE
      JOIN fulfillment.fulfillment_events estimate ON estimate.event_type = 'DELIVERY_ETA'
        AND estimate.appointment_id = ${appointmentId}::uuid AND estimate.payload_json->>'deliveryId' = delivery.id::text
        AND estimate.payload_json->>'stopId' = stop.id::text
        AND estimate.payload_json->>'sourceId' = source.id::text
      WHERE delivery.id = ${deliveryId}::uuid AND stop.removed_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM fulfillment.fulfillment_events incident
          WHERE incident.delivery_id = delivery.id AND incident.event_type = 'DISPATCH_EXCEPTION'
            AND incident.processed_at IS NULL AND incident.payload_json->>'tripId' = trip.id::text
        )
      LIMIT 1
    `;
    return eta
      ? {
          estimatedArrivalAt: eta.estimatedArrivalAt,
          etaUpdatedAt: eta.updatedAt.toISOString(),
        }
      : undefined;
  }

  async candidateDays(
    from: string,
    to: string,
    holidays: readonly string[],
    capacityRatio: number,
  ) {
    const ratioPercent = capacityRatioPercent(capacityRatio);
    // B4, B11: the caller bounds the window (booking window days) and passes the business holidays.
    const days = await this.prisma.$queryRaw<{ date: string }[]>`
      SELECT trip_date::text AS date
      FROM fulfillment.delivery_trips
      WHERE trip_date >= ${from}::date AND trip_date <= ${to}::date AND status = 'DRAFT'
        AND EXTRACT(ISODOW FROM trip_date) <> 7
        AND trip_date <> ALL(${[...holidays]}::date[])
      GROUP BY trip_date
      HAVING (SUM(capacity) * ${ratioPercent}::int) / 100 > (
        SELECT COUNT(*) FROM fulfillment.appointments
        WHERE scheduled_date = trip_date AND mode = 'DELIVERY' AND status = 'SCHEDULED'
      )
      ORDER BY trip_date
    `;
    return days.map(({ date }) => date);
  }

  listFollowUps(now: Date, orderIds?: string[]) {
    return this.readFollowUps(this.prisma, now, orderIds);
  }

  private async readFollowUps(
    tx: Prisma.TransactionClient,
    now: Date,
    orderIds?: string[],
  ): Promise<DeliveryFollowUp[]> {
    const filter = orderIds
      ? Prisma.sql`AND marker.order_id IN (${Prisma.join(orderIds.map((id) => Prisma.sql`${id}::uuid`))})`
      : Prisma.sql`AND marker.due_at <= ${now}`;
    const rows = await tx.$queryRaw<FollowUpRow[]>`
      SELECT marker.order_id, marker.due_at,
        last_contact.created_at AS last_contact_at, last_contact.outcome AS last_outcome
      FROM fulfillment.fulfillment_events marker
      LEFT JOIN LATERAL (
        SELECT entry.created_at, entry.payload_json->>'outcome' AS outcome
        FROM fulfillment.fulfillment_events entry
        WHERE entry.order_id = marker.order_id AND entry.event_type = 'DELIVERY_DATE_CALL_RECORDED'
        ORDER BY entry.created_at DESC, entry.id DESC LIMIT 1
      ) last_contact ON true
      WHERE marker.event_type = 'DELIVERY_DATE_CONTACT_DUE'
        AND marker.due_at IS NOT NULL ${filter}
        -- B11: an order without a valid booking is called again (never booked, released for
        -- non-payment, unscheduled by the Store or waiting for a new date after a failed attempt).
        -- A current booking, a handover or the switch to Store pickup takes it off the list.
        AND NOT EXISTS (
          SELECT 1 FROM fulfillment.appointments slot
          WHERE slot.order_id = marker.order_id AND slot.mode = 'DELIVERY'
            AND slot.status IN ('SCHEDULED', 'COMPLETED')
        )
        AND NOT EXISTS (
          SELECT 1 FROM fulfillment.fulfillment_events pickup
          WHERE pickup.order_id = marker.order_id AND pickup.event_type = 'DELIVERY_PICKUP_PENDING'
        )
        AND NOT EXISTS (
          SELECT 1 FROM fulfillment.fulfillment_events cancellation
          WHERE cancellation.order_id = marker.order_id AND cancellation.event_type = 'ORDER_CANCELLATION_STARTED'
        )
      ORDER BY marker.due_at, marker.order_id
    `;
    return rows.map((row) => ({
      orderId: row.order_id,
      status: now >= row.due_at ? 'NEEDS_DATE_CONTACT' : 'AWAITING_DATE',
      dueAt: row.due_at.toISOString(),
      lastContactAt: row.last_contact_at?.toISOString(),
      lastOutcome: row.last_outcome ?? undefined,
    }));
  }

  recordFollowUp(input: DeliveryFollowUpAction) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${input.orderId}::uuid::text, 0))
      `;
      const dedupeKey = `delivery-follow-up:${input.orderId}:${input.requestId}`;
      const [followUp] = await this.readFollowUps(tx, input.now, [
        input.orderId,
      ]);
      if (!followUp || followUp.status !== 'NEEDS_DATE_CONTACT')
        throw new ConflictException(
          'This order no longer needs a delivery date call',
        );
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
      });
      if (existing) {
        const saved = existing.payload_json;
        if (
          saved === null ||
          typeof saved !== 'object' ||
          Array.isArray(saved) ||
          saved.outcome !== input.outcome ||
          saved.staffUserId !== input.staffUserId ||
          saved.note !== (input.note ?? null)
        )
          throw new ConflictException(
            'The same delivery follow-up request has different data',
          );
        return {
          ...followUp,
          lastContactAt: existing.created_at.toISOString(),
          lastOutcome: input.outcome,
        };
      }
      await tx.fulfillment_events.create({
        data: {
          order_id: input.orderId,
          dedupe_key: dedupeKey,
          event_type: 'DELIVERY_DATE_CALL_RECORDED',
          created_at: input.now,
          processed_at: input.now,
          payload_json: {
            staffUserId: input.staffUserId,
            outcome: input.outcome,
            note: input.note ?? null,
          },
        },
      });
      return {
        ...followUp,
        lastContactAt: input.now.toISOString(),
        lastOutcome: input.outcome,
      };
    });
  }

  countDeclines(orderId: string) {
    return countDeliveryDeclines(this.prisma, orderId);
  }

  recordWindowResponse(
    input: DeliveryWindowResponseAction,
  ): Promise<DeliveryWindowResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${input.orderId}::uuid::text, 0))
      `;
        const dedupeKey = `delivery-window-response:${input.orderId}:${input.requestId}`;
        const existing = await tx.fulfillment_events.findUnique({
          where: { dedupe_key: dedupeKey },
        });
        if (existing) {
          const saved = jsonObject(existing.payload_json);
          if (
            !saved ||
            typeof saved.appointmentId !== 'string' ||
            saved.response !== input.response ||
            saved.note !== (input.note ?? null) ||
            saved.customerIdentityId !== input.customerIdentityId ||
            // An answer saved before the notice guard has no noticeId.
            (typeof saved.noticeId === 'string' &&
              saved.noticeId !== input.expectedNoticeId)
          )
            throw new ConflictException(
              'The same delivery window response has different data',
            );
          return {
            requestId: input.requestId,
            appointmentId: saved.appointmentId,
            response: input.response,
            note: input.note,
            respondedAt: existing.created_at.toISOString(),
            ...(typeof saved.noticeId === 'string' && {
              windowNoticeId: saved.noticeId,
            }),
            ...readDeclineOutcome(saved),
          };
        }
        const appointment = await tx.appointments.findFirst({
          where: {
            order_id: input.orderId,
            mode: 'DELIVERY',
            status: 'SCHEDULED',
          },
          select: { id: true, scheduled_date: true },
        });
        if (!appointment)
          throw new ConflictException('The order has no scheduled delivery');
        if (
          input.expectedAppointmentId !== undefined &&
          input.expectedAppointmentId !== appointment.id
        )
          throw new ConflictException(`APPOINTMENT_CHANGED:${appointment.id}`);
        // 04: the answer must be for the notice the customer saw. A trip cancelled and re-planned
        // (or no notice sent yet) means the customer must read the current window again.
        const notice = await findCurrentWindowNotice(tx, appointment.id);
        if (!notice || notice.id !== input.expectedNoticeId)
          throw new ConflictException(
            `${WINDOW_NOTICE_CHANGED}:${notice?.id ?? 'NONE'}`,
          );
        if (
          !isWindowResponseOpen(
            appointment.scheduled_date.toISOString().slice(0, 10),
            input.now,
          )
        )
          throw new ConflictException('WINDOW_RESPONSE_CLOSED');
        const decline =
          input.response === 'NOT_AVAILABLE'
            ? await this.declineBooking(tx, input, appointment)
            : undefined;
        await tx.fulfillment_events.create({
          data: {
            order_id: input.orderId,
            appointment_id: appointment.id,
            event_type: DELIVERY_WINDOW_RESPONSE,
            dedupe_key: dedupeKey,
            created_at: input.now,
            processed_at: input.now,
            payload_json: {
              requestId: input.requestId,
              appointmentId: appointment.id,
              customerIdentityId: input.customerIdentityId,
              response: input.response,
              note: input.note ?? null,
              noticeId: notice.id,
              timeWindow: notice.timeWindow ?? null,
              ...(decline && {
                deliveryUnscheduled: decline.deliveryUnscheduled,
                ...(decline.deliveryUnscheduled && {
                  declineCount: decline.declineCount ?? null,
                  homeDeliveryClosed: decline.homeDeliveryClosed ?? false,
                  deliveryId: decline.deliveryId ?? null,
                  tripId: decline.tripId ?? null,
                }),
              }),
            },
          },
        });
        return {
          requestId: input.requestId,
          appointmentId: appointment.id,
          response: input.response,
          note: input.note,
          respondedAt: input.now.toISOString(),
          windowNoticeId: notice.id,
          ...(decline &&
            (decline.deliveryUnscheduled
              ? {
                  deliveryUnscheduled: true,
                  declinesRemaining: declinesRemaining(
                    decline.declineCount ?? 0,
                  ),
                  homeDeliveryClosed: decline.homeDeliveryClosed === true,
                }
              : { deliveryUnscheduled: false })),
        };
      },
      { timeout: 8000 },
    );
  }

  /**
   * 04b (decision 10/12/2026): a NOT_AVAILABLE answer before the deadline takes the delivery off
   * its DRAFT trip with the same steps as a Store unschedule (B5): no fee, no counted failed
   * attempt, the booking ends CANCELLED_BY_CUSTOMER. The customer is invited to book again, and
   * the 30-day clock runs again as after a release for non-payment (the customer has no valid
   * booking by their own choice). The MAX_DELIVERY_DECLINES-th decline closes home delivery: the
   * attempt is cancelled and the order is switched to Store pickup with the same events as the
   * B10 failed-attempt limit (DELIVERY_PICKUP_PENDING / DELIVERY_PICKUP_READY, clock END).
   * When the trip is already published or the parcel left the release workflow, nothing is
   * removed and the answer is only recorded, as before (the trip stays locked after publication).
   * That path is defensive and unreachable in normal flow: a trip may be published only once the
   * D-1 answer deadline has passed (decision 10/12/2026, TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE),
   * so every answer accepted before the deadline finds its trip still DRAFT.
   */
  private async declineBooking(
    tx: Prisma.TransactionClient,
    input: DeliveryWindowResponseAction,
    appointment: { id: string; scheduled_date: Date },
  ): Promise<DeclineOutcome> {
    const now = input.now;
    const delivery = await findOpenDeliveryAttempt(tx, input.orderId);
    if (!delivery) return { deliveryUnscheduled: false };
    const removal = await removeDeliveryBooking(tx, {
      appointmentId: appointment.id,
      delivery,
      appointmentStatus: APPOINTMENT_CANCELLED_BY_CUSTOMER,
      now,
    });
    if (!removal.removed) return { deliveryUnscheduled: false };
    const declineCount = (await countDeliveryDeclines(tx, input.orderId)) + 1;
    const homeDeliveryClosed = reachesDeclineLimit(declineCount);
    if (homeDeliveryClosed) {
      await tx.deliveries.update({
        where: { id: delivery.id },
        data: { status: 'CANCELLED', updated_at: now },
      });
      // B11: the switch to Store pickup ends the 30-day clock.
      await this.clock.record(
        tx,
        input.orderId,
        { type: 'END', reason: 'SWITCHED_TO_PICKUP' },
        now,
      );
      await tx.fulfillment_events.createMany({
        data: ['DELIVERY_PICKUP_PENDING', 'DELIVERY_PICKUP_READY'].map(
          (eventType) => ({
            order_id: input.orderId,
            delivery_id: delivery.id,
            event_type: eventType,
            dedupe_key: eventType + ':' + delivery.id,
            due_at: now,
            payload_json: { notice: 'DECLINE_LIMIT' },
          }),
        ),
      });
    } else {
      // The operational rebook marker lets the customer book the same attempt again, free.
      await tx.fulfillment_events.create({
        data: {
          order_id: input.orderId,
          delivery_id: delivery.id,
          event_type: 'DELIVERY_REBOOK_EMAIL',
          dedupe_key: `DELIVERY_INCIDENT_REBOOK:${delivery.id}:${input.requestId}`,
          created_at: now,
          due_at: now,
          payload_json: {
            notice: 'CUSTOMER_DECLINED',
            deliveryDate: appointment.scheduled_date.toISOString().slice(0, 10),
          },
        },
      });
      await this.clock.record(tx, input.orderId, { type: 'RESUME' }, now);
    }
    return {
      deliveryUnscheduled: true,
      declineCount,
      homeDeliveryClosed,
      deliveryId: delivery.id,
      tripId: removal.tripId,
    };
  }

  async schedule(input: ScheduleDeliveryAppointment) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${input.orderId}::uuid::text, 0))
      `;
        await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${'fulfillment:delivery-date:' + input.date}, 0))
      `;
        const previous = await tx.appointments.findFirst({
          where: { order_id: input.orderId, status: 'SCHEDULED' },
        });
        const blocked = await tx.fulfillment_events.findFirst({
          where: {
            order_id: input.orderId,
            event_type: 'ORDER_CANCELLATION_STARTED',
          },
          select: { id: true },
        });
        if (blocked)
          throw new ConflictException(
            'The order is no longer open for delivery scheduling',
          );
        // 04b: after the last allowed decline home delivery is closed (Store pickup).
        if (reachesDeclineLimit(await countDeliveryDeclines(tx, input.orderId)))
          throw new ConflictException(DELIVERY_DECLINE_LIMIT_REACHED);
        const latestChange = await tx.fulfillment_events.findFirst({
          where: {
            order_id: input.orderId,
            event_type: 'DELIVERY_CHANGE_REQUESTED',
            payload_json: { path: ['status'], equals: 'APPROVED' },
          },
          orderBy: [{ processed_at: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
        if (latestChange?.id !== input.deliveryApprovalId)
          throw new ConflictException('The approved delivery details changed');
        const dedupeKey = `delivery-appointment:${input.orderId}:${input.requestId}`;
        const sent = await tx.fulfillment_events.findUnique({
          where: { dedupe_key: dedupeKey },
        });
        if (sent) {
          if (
            !previous ||
            previous.mode !== 'DELIVERY' ||
            sent.appointment_id !== previous.id
          ) {
            throw new ConflictException('The delivery schedule has changed');
          }
          const appointment = toAppointment(previous);
          if (
            appointment.date !== input.date ||
            appointment.latitude !== input.point.latitude ||
            appointment.longitude !== input.point.longitude
          ) {
            throw new ConflictException(
              'The same delivery request has different data',
            );
          }
          return appointment;
        }
        if (
          previous?.id !== input.expectedAppointmentId ||
          (previous && previous.mode !== 'DELIVERY')
        ) {
          throw new ConflictException('The delivery schedule has changed');
        }
        const now = new Date();
        const previousPaid = previous
          ? await isPaymentGatePaid(tx, previous.id)
          : false;
        // B2: the current booking can change before the cutoff of its date; an unpaid one only
        // while its hold lasts.
        if (
          input.bookingCutoff <= now ||
          (previous &&
            !canChangeDeliveryBooking({
              now,
              bookingCutoff: deliveryBookingCutoff(
                previous.scheduled_date.toISOString().slice(0, 10),
                input.cutoffTime,
              ),
              holdDeadline: previous.payment_deadline_at ?? undefined,
              paidInTime: previousPaid,
            }))
        ) {
          throw new ConflictException(
            'The delivery schedule is past the change deadline',
          );
        }
        if (previous) {
          const point = readDeliveryPoint(previous.delivery_snapshot_json);
          if (
            point?.latitude !== input.point.latitude ||
            point.longitude !== input.point.longitude
          )
            throw new ConflictException(
              'Ask the Store to change the pinned delivery location',
            );
        }
        const redelivery = await tx.deliveries.findFirst({
          where: {
            order_id: input.orderId,
            claim_id: null,
            status: 'CREATED',
            OR: [
              { attempt_no: { gt: FIRST_DELIVERY_ATTEMPT_NO } },
              {
                fulfillment_events: {
                  some: {
                    event_type: 'DELIVERY_REBOOK_EMAIL',
                    dedupe_key: { startsWith: 'DELIVERY_INCIDENT_REBOOK:' },
                  },
                },
              },
            ],
          },
          select: { id: true, adjustment_amount: true, attempt_no: true },
        });
        if (
          input.expectedRedeliveryId !== undefined &&
          input.expectedRedeliveryId !== (redelivery?.id ?? 'none')
        )
          throw new ConflictException(
            `REDELIVERY_CHANGED:${redelivery?.id ?? 'none'}`,
          );
        if (input.redeliveryId !== redelivery?.id)
          throw new ConflictException('The current delivery attempt changed');
        const assignedDelivery = await tx.deliveries.findFirst({
          where: {
            order_id: input.orderId,
            claim_id: null,
            ...(redelivery && { id: { not: redelivery.id } }),
            status: {
              notIn: ['CANCELLED', 'DELIVERY_FAILED', 'RETURNED_TO_STORE'],
            },
          },
          select: { id: true },
        });
        if (assignedDelivery)
          throw new ConflictException(
            'Ask the Store to reschedule this delivery',
          );

        const date = new Date(input.date);
        const trips = await tx.delivery_trips.findMany({
          where: { trip_date: date, status: 'DRAFT' },
          select: { capacity: true },
        });
        const booked = await tx.appointments.findMany({
          where: {
            mode: 'DELIVERY',
            status: 'SCHEDULED',
            scheduled_date: date,
            NOT: { order_id: input.orderId },
          },
          select: { delivery_snapshot_json: true },
        });
        const capacities = trips.map((trip) => trip.capacity);
        const available = bookableCapacity(
          capacities.reduce((sum, capacity) => sum + capacity, 0),
          input.capacityRatio,
        );
        if (booked.length + 1 > available)
          throw new ConflictException(
            'The chosen delivery date has no remaining places',
          );
        const points = booked.map(({ delivery_snapshot_json }) => {
          const point = readDeliveryPoint(delivery_snapshot_json);
          if (!point)
            throw new ConflictException(
              'A scheduled delivery is missing its location',
            );
          return point;
        });
        if (!(await this.routes.canFit([...points, input.point], capacities))) {
          throw new ConflictException(
            'The chosen date does not have a feasible delivery route',
          );
        }
        if (input.bookingCutoff <= new Date())
          throw new ConflictException('The delivery booking deadline elapsed');
        // B2: a reschedule during an unpaid cycle keeps the cycle start (no new hold).
        const holdStartedAt = deliveryHoldStart(
          now,
          previous
            ? {
                startedAt: previous.payment_hold_started_at ?? undefined,
                paidInTime: previousPaid,
              }
            : undefined,
        );
        const paymentDeadline = deliveryHoldDeadline(
          holdStartedAt,
          input.bookingCutoff,
          input.holdHours,
        );
        if (paymentDeadline <= new Date())
          throw new ConflictException('The delivery booking deadline elapsed');

        if (previous) {
          await tx.appointments.update({
            where: { id: previous.id },
            data: { status: 'SUPERSEDED' },
          });
          await tx.handover_sessions.updateMany({
            where: {
              appointment_id: previous.id,
              status: { in: ['CREATED', 'VERIFIED'] },
            },
            data: { status: 'CANCELLED' },
          });
        }
        const appointment = await tx.appointments.create({
          data: {
            order_id: input.orderId,
            mode: 'DELIVERY',
            scheduled_date: date,
            payment_deadline_at: paymentDeadline,
            payment_hold_started_at: holdStartedAt,
            delivery_snapshot_json: {
              ...input.point,
              address: { ...input.address },
              recipientName: input.recipientName,
              recipientPhone: input.recipientPhone,
              // Only a redelivery the Manager opened (attempt 2 or later) carries the
              // redelivery payment gate (its fee may be 0). An operational rebook keeps
              // the first attempt and the order's normal payment rule.
              ...(redelivery &&
                (isRedeliveryAttempt(redelivery.attempt_no)
                  ? {
                      redeliveryId: redelivery.id,
                      redeliveryAmountDue:
                        redelivery.adjustment_amount.toNumber(),
                    }
                  : { operationalRebookId: redelivery.id })),
            },
            created_by_customer_identity_id: input.customerIdentityId,
          },
        });
        if (redelivery)
          await tx.deliveries.update({
            where: { id: redelivery.id },
            data: { scheduled_date: date },
          });
        await tx.fulfillment_events.create({
          data: {
            order_id: input.orderId,
            appointment_id: appointment.id,
            event_type: 'DELIVERY_APPOINTMENT_SCHEDULED',
            dedupe_key: dedupeKey,
            payload_json: { previousAppointmentId: previous?.id ?? null },
          },
        });
        const reminderDate = new Date(date.getTime() - 3 * 86_400_000);
        reminderDate.setUTCHours(2);
        const notificationDates = [
          { type: 'DELIVERY_DATE_CONFIRMED', due: now },
          // B2: the hold ends at the earlier of cycle start + hold hours and the D-1 cutoff.
          { type: 'DELIVERY_PAYMENT_CUTOFF', due: paymentDeadline },
        ];
        if (reminderDate > now)
          notificationDates.push({
            type: 'DELIVERY_REMINDER_D3',
            due: reminderDate,
          });
        // B2: hold reminder DELIVERY_HOLD_REMINDER_HOURS before the deadline, only when that long
        // remains now. Its due_at is fixed here, so a later change of the setting never moves it.
        const holdReminderAt = deliveryHoldReminderAt(
          paymentDeadline,
          now,
          input.holdReminderHours,
        );
        if (holdReminderAt)
          notificationDates.push({
            type: 'DELIVERY_HOLD_REMINDER',
            due: holdReminderAt,
          });
        await tx.fulfillment_events.createMany({
          data: notificationDates.map(({ type, due }) => ({
            order_id: input.orderId,
            appointment_id: appointment.id,
            event_type: type,
            dedupe_key: type + ':' + appointment.id,
            due_at: due,
          })),
        });
        // B11: a valid booking pauses the 30-day clock.
        await this.clock.record(
          tx,
          input.orderId,
          { type: 'PAUSE', reason: 'VALID_BOOKING' },
          now,
        );
        return toAppointment(appointment);
      },
      { timeout: 8000 },
    );
  }
}
