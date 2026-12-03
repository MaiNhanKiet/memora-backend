import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  DELIVERY_ASSIGNMENT_STATUSES,
  type AssignedDelivery,
  type OrderDeliveryAddress,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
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
const ASSIGNMENT = {
  ...SUMMARY,
  assigned_at: true,
} as const satisfies Prisma.deliveriesSelect;
const DETAILS = {
  ...SUMMARY,
  recipient_name: true,
  recipient_phone: true,
  address_snapshot_json: true,
} as const satisfies Prisma.deliveriesSelect;
const SORT: Prisma.deliveriesOrderByWithRelationInput[] = [
  { created_at: 'desc' },
  { id: 'desc' },
];

function toSummary(
  row: Prisma.deliveriesGetPayload<{ select: typeof SUMMARY }>,
) {
  const date = row.scheduled_date;
  const startTime = row.delivery_window_start;
  const endTime = row.delivery_window_end;
  const window =
    date && startTime && endTime
      ? {
          date: date.toISOString().slice(0, 10),
          startTime: startTime.toISOString().slice(11, 16),
          endTime: endTime.toISOString().slice(11, 16),
        }
      : undefined;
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
    const { street, city, ward, district } = raw;
    if (typeof street === 'string' && typeof city === 'string') {
      return {
        street,
        city,
        ward: typeof ward === 'string' ? ward : undefined,
        district: typeof district === 'string' ? district : undefined,
      };
    }
  }
  throw new ServiceUnavailableException(
    'Saved delivery address is unavailable',
  );
}

function toDelivery(
  row: Prisma.deliveriesGetPayload<{ select: typeof DETAILS }>,
): AssignedDelivery {
  return {
    summary: toSummary(row),
    recipient: { name: row.recipient_name, phone: row.recipient_phone ?? '' },
    address: readAddress(row.address_snapshot_json),
  };
}

@Injectable()
export class PrismaDeliveryRepository implements DeliveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findFirstForOrder(orderId: string) {
    const row = await this.prisma.deliveries.findFirst({
      where: { ...FIRST_SALE_DELIVERY, order_id: orderId },
      select: DETAILS,
    });
    return row ? toDelivery(row) : undefined;
  }

  createFirst({ orderId, recipient, address, window }: DeliveryDraft) {
    return this.prisma.$transaction(async (tx) => {
      const [inserted] = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO fulfillment.deliveries (
          order_id, recipient_name, recipient_phone, address_snapshot_json,
          scheduled_date, delivery_window_start, delivery_window_end
        ) VALUES (
          ${orderId}::uuid, ${recipient.name}, ${recipient.phone}, ${JSON.stringify(address)}::jsonb,
          ${window?.date ?? null}::date, ${window?.startTime ?? null}::time, ${window?.endTime ?? null}::time
        ) ON CONFLICT (order_id, attempt_no) WHERE claim_id IS NULL DO NOTHING
        RETURNING id
      `;
      const row = await tx.deliveries.findFirstOrThrow({
        where: { ...FIRST_SALE_DELIVERY, order_id: orderId },
        select: DETAILS,
      });
      return { delivery: toDelivery(row), created: Boolean(inserted) };
    });
  }

  async findForAssignment(deliveryId: string) {
    const row = await this.prisma.deliveries.findFirst({
      where: { ...FIRST_SALE_DELIVERY, id: deliveryId },
      select: ASSIGNMENT,
    });
    return row ? toAssignment(row) : undefined;
  }

  assignFirst(deliveryId: string, staffId: string, actorId: string) {
    const where = { ...FIRST_SALE_DELIVERY, id: deliveryId };
    return this.prisma.$transaction(async (tx) => {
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
      ...FIRST_SALE_DELIVERY,
      status: status ?? { in: [...DELIVERY_ASSIGNMENT_STATUSES] },
      assigned_delivery_staff_id: assignee,
    } satisfies Prisma.deliveriesWhereInput;
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.deliveries.findMany({
          where,
          select: SUMMARY,
          orderBy: SORT,
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.deliveries.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { deliveries: rows.map(toSummary), total };
  }

  async listAssigned(staffId: string) {
    const rows = await this.prisma.deliveries.findMany({
      where: {
        ...FIRST_SALE_DELIVERY,
        status: 'ASSIGNED',
        assigned_delivery_staff_id: staffId,
      },
      select: DETAILS,
      orderBy: SORT,
    });
    return rows.map(toDelivery);
  }
}
