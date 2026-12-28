import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DELIVERY_ASSIGNMENT_STATUSES,
  type AssignedDelivery,
  type DeliverySummary,
  type OrderDeliveryAddress,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  isMemoraFaultReason,
  isRedeliveryAttempt,
} from '../../shared/delivery-attempts/delivery-attempts';
import type {
  DeliveryAssignmentRecord,
  DeliveryDraft,
  DeliveryListFilters,
  DeliveryRepository,
} from '../application/delivery.repository';

const FIRST_SALE_DELIVERY = { attempt_no: 1, claim_id: null } as const;
const SUMMARY = {
  id: true,
  order_id: true,
  attempt_no: true,
  status: true,
  assigned_delivery_staff_id: true,
  scheduled_date: true,
  delivery_window_start: true,
  delivery_window_end: true,
} as const satisfies Prisma.deliveriesSelect;
const LISTED = {
  ...SUMMARY,
  failed_at: true,
  failure_reason: true,
  attempt_counted: true,
  fault_confirmed_at: true,
} as const satisfies Prisma.deliveriesSelect;
/** Statuses of an attempt that failed on the road (B10). */
const FAILED_DELIVERY_STATUSES: readonly string[] = [
  'DELIVERY_FAILED',
  'RETURN_TO_STORE',
  'RETURNED_TO_STORE',
];

/**
 * 06 (B10): failure reason and limit bookkeeping of a listed attempt. A failed attempt with a
 * MEMORA-fault reason the Manager has not reviewed yet needs the confirmation when the
 * redelivery is opened.
 */
function toFailureState(
  row: Prisma.deliveriesGetPayload<{ select: typeof LISTED }>,
) {
  const failureReason = row.failure_reason ?? undefined;
  const faultReviewed = row.fault_confirmed_at !== null;
  return {
    failureReason,
    attemptCounted: row.attempt_counted,
    faultReviewed,
    requiresMemoraFaultConfirmation:
      FAILED_DELIVERY_STATUSES.includes(row.status) &&
      isMemoraFaultReason(failureReason) &&
      !faultReviewed,
  };
}
const ASSIGNMENT = {
  ...SUMMARY,
  assigned_at: true,
} as const satisfies Prisma.deliveriesSelect;
export const DELIVERY_DETAILS = {
  ...SUMMARY,
  recipient_name: true,
  recipient_phone: true,
  address_snapshot_json: true,
} as const satisfies Prisma.deliveriesSelect;
const SORT: Prisma.deliveriesOrderByWithRelationInput[] = [
  { created_at: 'desc' },
  { id: 'desc' },
];

function jsonObject(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/** The booked window of a delivery, when its date and both times are set. */
export function toDeliveryWindow(
  row: Pick<
    Prisma.deliveriesGetPayload<{ select: typeof SUMMARY }>,
    'scheduled_date' | 'delivery_window_start' | 'delivery_window_end'
  >,
) {
  const date = row.scheduled_date;
  const startTime = row.delivery_window_start;
  const endTime = row.delivery_window_end;
  return date && startTime && endTime
    ? {
        date: date.toISOString().slice(0, 10),
        startTime: startTime.toISOString().slice(11, 16),
        endTime: endTime.toISOString().slice(11, 16),
      }
    : undefined;
}

function toSummary(
  row: Prisma.deliveriesGetPayload<{ select: typeof SUMMARY }>,
) {
  const window = toDeliveryWindow(row);
  return {
    deliveryId: row.id,
    orderId: row.order_id,
    attemptNo: row.attempt_no,
    status: row.status,
    staffId: row.assigned_delivery_staff_id ?? undefined,
    window,
  };
}

function toAssignment(
  row: Prisma.deliveriesGetPayload<{ select: typeof ASSIGNMENT }>,
): DeliveryAssignmentRecord {
  return { ...toSummary(row), assignedAt: row.assigned_at?.toISOString() };
}

function readAddress(raw: Prisma.JsonValue): OrderDeliveryAddress {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    const { street, city, ward, district, wardCode } = raw;
    if (typeof street === 'string' && typeof city === 'string') {
      return {
        street,
        city,
        ward: typeof ward === 'string' ? ward : undefined,
        district: typeof district === 'string' ? district : undefined,
        wardCode: typeof wardCode === 'string' ? wardCode : undefined,
      };
    }
  }
  throw new ServiceUnavailableException(
    'Saved delivery address is unavailable',
  );
}

function readBooking(raw: Prisma.JsonValue) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    typeof raw.recipientName !== 'string' ||
    typeof raw.recipientPhone !== 'string' ||
    !raw.address
  )
    throw new ConflictException(
      'Delivery booking is missing recipient or address details',
    );
  return {
    recipient: { name: raw.recipientName, phone: raw.recipientPhone },
    address: readAddress(raw.address),
  };
}

export function toDelivery(
  row: Prisma.deliveriesGetPayload<{ select: typeof DELIVERY_DETAILS }>,
): AssignedDelivery {
  return {
    summary: toSummary(row),
    recipient: { name: row.recipient_name, phone: row.recipient_phone ?? '' },
    address: readAddress(row.address_snapshot_json),
  };
}

@Injectable()
export class PrismaDeliveryRepository implements DeliveryRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async getScheduledDeliverySnapshot(orderId: string) {
    const appointment = await this.prisma.appointments.findFirst({
      where: { order_id: orderId, mode: 'DELIVERY', status: 'SCHEDULED' },
      select: { delivery_snapshot_json: true },
    });
    return appointment
      ? readBooking(appointment.delivery_snapshot_json)
      : undefined;
  }

  async findFirstForOrder(orderId: string) {
    const row = await this.prisma.deliveries.findFirst({
      where: { ...FIRST_SALE_DELIVERY, order_id: orderId },
      select: DELIVERY_DETAILS,
    });
    return row ? toDelivery(row) : undefined;
  }

  createFirst({ orderId, recipient, address, window }: DeliveryDraft) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))
      `;
      const appointment = await tx.appointments.findFirst({
        where: { order_id: orderId, mode: 'DELIVERY', status: 'SCHEDULED' },
        select: {
          id: true,
          scheduled_date: true,
          delivery_snapshot_json: true,
        },
      });
      const gate =
        appointment &&
        (await tx.fulfillment_events.findUnique({
          where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointment.id },
          select: { processed_at: true, payload_json: true },
        }));
      if (
        !appointment ||
        !gate?.processed_at ||
        !gate.payload_json ||
        typeof gate.payload_json !== 'object' ||
        Array.isArray(gate.payload_json) ||
        gate.payload_json.outcome !== 'PAID_IN_TIME'
      ) {
        throw new ConflictException(
          'An active delivery appointment with verified payment is required',
        );
      }
      const scheduledDate = appointment.scheduled_date
        .toISOString()
        .slice(0, 10);
      const booking = readBooking(appointment.delivery_snapshot_json);
      if (
        booking.recipient.name !== recipient.name ||
        booking.recipient.phone !== recipient.phone ||
        booking.address.street !== address.street ||
        booking.address.city !== address.city ||
        booking.address.ward !== address.ward ||
        booking.address.district !== address.district
      )
        throw new ConflictException('Delivery address or recipient changed');
      if (window && window.date !== scheduledDate)
        throw new ConflictException(
          'Delivery window must match the confirmed date',
        );
      const [inserted] = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO fulfillment.deliveries (
          order_id, recipient_name, recipient_phone, address_snapshot_json,
          scheduled_date, delivery_window_start, delivery_window_end
        ) VALUES (
          ${orderId}::uuid, ${recipient.name}, ${recipient.phone}, ${JSON.stringify(address)}::jsonb,
          ${scheduledDate}::date, ${window?.startTime ?? null}::time, ${window?.endTime ?? null}::time
        ) ON CONFLICT (order_id, attempt_no) WHERE claim_id IS NULL DO NOTHING
        RETURNING id
      `;
      const row = await tx.deliveries.findFirstOrThrow({
        where: { ...FIRST_SALE_DELIVERY, order_id: orderId },
        select: DELIVERY_DETAILS,
      });
      return { delivery: toDelivery(row), created: Boolean(inserted) };
    });
  }

  async findForAssignment(deliveryId: string) {
    const row = await this.prisma.deliveries.findFirst({
      where: { claim_id: null, id: deliveryId },
      select: ASSIGNMENT,
    });
    return row ? toAssignment(row) : undefined;
  }

  assignFirst(deliveryId: string, staffId: string, actorId: string) {
    const where = { claim_id: null, id: deliveryId };
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.deliveries.findFirst({
        where,
        select: {
          order_id: true,
          attempt_no: true,
          scheduled_date: true,
          status: true,
        },
      });
      if (!delivery) return undefined;
      // A redelivery the Manager opened (attempt 2 or later, B10) needs its paid booking.
      if (
        isRedeliveryAttempt(delivery.attempt_no) &&
        delivery.status === 'CREATED'
      ) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${delivery.order_id}::uuid::text, 0))`;
        const appointment = await tx.appointments.findFirst({
          where: {
            order_id: delivery.order_id,
            mode: 'DELIVERY',
            status: 'SCHEDULED',
            scheduled_date: delivery.scheduled_date ?? undefined,
          },
          select: { id: true, delivery_snapshot_json: true },
        });
        const snapshot = appointment?.delivery_snapshot_json;
        const finance =
          appointment &&
          (await tx.fulfillment_events.findUnique({
            where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointment.id },
            select: { processed_at: true, payload_json: true },
          }));
        const result = finance?.payload_json;
        if (
          !delivery.scheduled_date ||
          !snapshot ||
          typeof snapshot !== 'object' ||
          Array.isArray(snapshot) ||
          snapshot.redeliveryId !== deliveryId ||
          !finance?.processed_at ||
          !result ||
          typeof result !== 'object' ||
          Array.isArray(result) ||
          result.outcome !== 'PAID_IN_TIME'
        )
          throw new ConflictException(
            'Redelivery requires a scheduled and paid appointment',
          );
      }
      await tx.deliveries.updateMany({
        where: {
          ...where,
          status: 'CREATED',
          assigned_delivery_staff_id: null,
        },
        data: {
          status: 'ASSIGNED',
          assigned_delivery_staff_id: staffId,
          assigned_by_user_id: actorId,
          assigned_at: new Date(),
          updated_at: new Date(),
        },
      });
      const row = await tx.deliveries.findFirst({ where, select: ASSIGNMENT });
      return row ? toAssignment(row) : undefined;
    });
  }

  async list({ status, assignee, page, limit }: DeliveryListFilters) {
    const where = {
      claim_id: null,
      status: status ?? { in: [...DELIVERY_ASSIGNMENT_STATUSES] },
      assigned_delivery_staff_id: assignee,
    } satisfies Prisma.deliveriesWhereInput;
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.deliveries.findMany({
          where,
          select: LISTED,
          orderBy: SORT,
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.deliveries.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const returns = await this.prisma.fulfillment_events.findMany({
      where: {
        delivery_id: { in: rows.map(({ id }) => id) },
        event_type: 'STORE_RETURN_RECEIVE',
      },
      select: { id: true, delivery_id: true, created_at: true },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    const windows = await this.readWindowState(rows);
    return {
      deliveries: rows.map((row) => {
        const receipt = returns.find(
          ({ delivery_id }) => delivery_id === row.id,
        );
        return {
          ...toSummary(row),
          failedAt: row.failed_at?.toISOString(),
          returnedAt: receipt?.created_at.toISOString(),
          returnReceiptId: receipt?.id,
          ...toFailureState(row),
          ...windows.get(row.id),
        };
      }),
      total,
    };
  }

  /**
   * D-1 window notice and customer answer of each listed delivery, read against the order's
   * current scheduled delivery appointment (same notice rule as the trip read).
   */
  private async readWindowState(
    rows: readonly { id: string; order_id: string }[],
  ) {
    const state = new Map<
      string,
      Pick<
        DeliverySummary,
        | 'appointmentId'
        | 'windowNotice'
        | 'windowResponse'
        | 'rescheduledAfterNotice'
      >
    >();
    if (!rows.length) return state;
    const orderIds = [...new Set(rows.map(({ order_id }) => order_id))];
    const [appointments, events] = await Promise.all([
      this.prisma.appointments.findMany({
        where: {
          order_id: { in: orderIds },
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        select: { id: true, order_id: true },
      }),
      this.prisma.fulfillment_events.findMany({
        where: {
          order_id: { in: orderIds },
          event_type: {
            in: ['DELIVERY_REMINDER_D1', 'DELIVERY_WINDOW_RESPONSE'],
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
    ]);
    const noticeStatus = (payload: Prisma.JsonValue) => {
      const body = jsonObject(payload);
      return body?.sentAt
        ? ('SENT' as const)
        : body?.emailFailed
          ? ('FAILED' as const)
          : ('PENDING' as const);
    };
    for (const row of rows) {
      const current = appointments.find(
        ({ order_id }) => order_id === row.order_id,
      )?.id;
      const notices = events.filter(
        (event) =>
          event.event_type === 'DELIVERY_REMINDER_D1' &&
          event.order_id === row.order_id &&
          jsonObject(event.payload_json)?.deliveryId === row.id,
      );
      const notice = current
        ? notices.find((event) => event.appointment_id === current)
        : undefined;
      const answer = current
        ? events.find(
            (event) =>
              event.event_type === 'DELIVERY_WINDOW_RESPONSE' &&
              event.appointment_id === current,
          )
        : undefined;
      const answerBody = jsonObject(answer?.payload_json);
      const sentBefore = notices.some(
        (event) =>
          event.appointment_id !== current &&
          noticeStatus(event.payload_json) === 'SENT',
      );
      state.set(row.id, {
        // 05: the booking a Manager unschedule guards with expectedAppointmentId.
        appointmentId: current,
        windowNotice: notice
          ? {
              status: noticeStatus(notice.payload_json),
              sentAt:
                typeof jsonObject(notice.payload_json)?.sentAt === 'string'
                  ? (jsonObject(notice.payload_json)?.sentAt as string)
                  : undefined,
            }
          : undefined,
        windowResponse:
          answer &&
          typeof answerBody?.requestId === 'string' &&
          (answerBody.response === 'OK' ||
            answerBody.response === 'NOT_AVAILABLE')
            ? {
                requestId: answerBody.requestId,
                appointmentId: answer.appointment_id ?? '',
                response: answerBody.response,
                note:
                  typeof answerBody.note === 'string'
                    ? answerBody.note
                    : undefined,
                respondedAt: answer.created_at.toISOString(),
              }
            : undefined,
        rescheduledAfterNotice:
          sentBefore &&
          (!notice || noticeStatus(notice.payload_json) !== 'SENT'),
      });
    }
    return state;
  }

  listAssigned(staffId: string, assignedOnly: boolean) {
    return listAssignedDeliveries(this.prisma, staffId, assignedOnly);
  }
}

/**
 * The shipper's open deliveries (never DELIVERED, RETURNED_TO_STORE, a claim delivery or one
 * on a DRAFT trip).
 * Takes a client so the shipper dashboard can read it inside its snapshot transaction.
 */
export async function listAssignedDeliveries(
  client: Pick<Prisma.TransactionClient, 'deliveries'>,
  staffId: string,
  assignedOnly: boolean,
): Promise<AssignedDelivery[]> {
  const rows = await client.deliveries.findMany({
    where: {
      claim_id: null,
      OR: [
        // Decision Q05: never a delivery whose stop is on a DRAFT trip; an ASSIGNED delivery
        // on no trip yet is still listed.
        {
          status: 'ASSIGNED',
          NOT: {
            delivery_trip_stops: {
              some: { removed_at: null, trip: { status: 'DRAFT' } },
            },
          },
        },
        ...(!assignedOnly
          ? [
              {
                status: {
                  in: [
                    'READY_FOR_PICKUP',
                    'PICKED_UP',
                    'OUT_FOR_DELIVERY',
                    'DELIVERY_FAILED',
                    'RETURN_TO_STORE',
                  ],
                },
                delivery_trip_stops: {
                  some: {
                    removed_at: null,
                    trip: { status: { in: ['PUBLISHED', 'IN_PROGRESS'] } },
                  },
                },
              },
            ]
          : []),
      ],
      assigned_delivery_staff_id: staffId,
    },
    select: DELIVERY_DETAILS,
    orderBy: SORT,
  });
  return rows.map(toDelivery);
}
