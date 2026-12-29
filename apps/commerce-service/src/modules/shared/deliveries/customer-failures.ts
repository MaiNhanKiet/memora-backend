import type { V3Client } from '../v3-client';

/** Too many deliveries of the order failed by the customer: only the store hands the rings over (FUL-09). */
export async function isStoreOnly(
  db: V3Client,
  orderId: string,
  /** `delivery_max_customer_failures` of the settings. */
  maxFailures: number,
): Promise<boolean> {
  const failures = await db.deliveries.count({
    where: {
      order_id: orderId,
      status: { in: ['FAILED', 'REJECTED'] },
      fault_party: 'CUSTOMER',
    },
  });
  return failures >= maxFailures;
}
