import type { Prisma } from '../../../../generated/prisma/client';

/** For its transaction: another one can hold the lock for seconds, a new schedule plans a month of days. */
export const DELIVERY_PLAN_TRANSACTION = { maxWait: 5_000, timeout: 15_000 };

/**
 * For everything that uses or changes the room of a delivery day: a new hold, a schedule, a plan, a
 * trip. Held until the transaction ends. An order and its payments are locked before it (`lockOrder`),
 * the stock after it, and nothing outside the database is asked while it is held.
 */
export async function lockDeliveryPlan(
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended('delivery-plan', 0))`;
}
