import type { Prisma } from '../../../../../generated/prisma/client';
import { addDays, momentOn } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';

/** Requests for this very day that the customer still wants or wanted until the answer. */
export function askedOn(date: string): Prisma.delivery_requestsWhereInput {
  return {
    request_type: 'SAME_DAY',
    status: { not: 'CANCELLED' },
    created_at: {
      gte: momentOn(date, '00:00'),
      lt: momentOn(addDays(date, 1), '00:00'),
    },
  };
}

/** Those that nobody has decided. */
export function waitingOn(date: string): Prisma.delivery_requestsWhereInput {
  return { ...askedOn(date), status: 'PENDING' };
}

export function countWaiting(db: V3Client, date: string): Promise<number> {
  return db.delivery_requests.count({ where: waitingOn(date) });
}
