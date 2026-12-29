import type { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { DeliveryRules } from '../domain/delivery-choice';

export async function readDeliveryRules(
  settings: PlatformSettings,
): Promise<DeliveryRules> {
  const [
    cutoffTime,
    bookingDays,
    holidays,
    holdMinutes,
    stopMinutes,
    maxCustomerFailures,
  ] = await Promise.all([
    settings.get('delivery_cutoff_time'),
    settings.get('delivery_booking_days'),
    settings.get('store_holidays'),
    settings.get('delivery_hold_minutes'),
    settings.get('delivery_stop_minutes'),
    settings.get('delivery_max_customer_failures'),
  ]);
  return {
    cutoffTime,
    bookingDays,
    holidays,
    holdMinutes,
    stopMinutes,
    maxCustomerFailures,
  };
}
