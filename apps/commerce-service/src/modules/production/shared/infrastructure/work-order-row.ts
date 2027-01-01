import type { Prisma } from '../../../../../generated/prisma/client';
import type { Person } from '../domain/stored-work-order';

/** A work order with its ring, its order, the quote of the ring and the claim it is for. */
export const WITH_RING = {
  users_work_orders_jeweler_user_idTousers: {
    select: { id: true, full_name: true },
  },
  claims: {
    select: {
      id: true,
      claim_code: true,
      requester_user_id: true,
      resolution: true,
      new_serial_no: true,
      evidence_asset_ids: true,
    },
  },
  ring_items: {
    include: {
      orders: { select: { id: true, order_code: true, customer_id: true } },
      quotes: {
        select: {
          expected_completion_date: true,
          quote_requests: { select: { technical_spec: true } },
        },
      },
    },
  },
} satisfies Prisma.work_ordersInclude;

export type WorkOrderRow = Prisma.work_ordersGetPayload<{
  include: typeof WITH_RING;
}>;

/** WARRANTY, but the whole ring is made again: its parts count as for a new one. */
export function isExchange({ claims: [claim] }: WorkOrderRow): boolean {
  return claim?.resolution === 'EXCHANGE';
}

/** A DATE is midnight UTC here. */
export function dayOf(date: Date | null | undefined): string | undefined {
  return date?.toISOString().slice(0, 10);
}

export function dateOf(day: string): Date;
export function dateOf(day: string | undefined): Date | undefined;
export function dateOf(day: string | undefined): Date | undefined {
  return day === undefined ? undefined : new Date(day);
}

export function personOf(user: { id: string; full_name: string }): Person {
  return { userId: user.id, fullName: user.full_name };
}
