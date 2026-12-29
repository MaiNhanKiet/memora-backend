import type { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { DeliveryProgress } from '../domain/delivery-progress';

/** `delivery_max_customer_failures`. Not asked for when none of these orders can have reached it. */
export async function failureLimit(
  settings: PlatformSettings,
  orders: readonly Pick<DeliveryProgress, 'customerFailures'>[],
): Promise<number> {
  return orders.some(({ customerFailures }) => customerFailures > 0)
    ? settings.get('delivery_max_customer_failures')
    : Infinity;
}
