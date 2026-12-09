/**
 * B3, B8 (Leader decisions 2026-12-09): operational settings shared by the fulfillment
 * features. Pure rules: no Nest, Prisma or gRPC.
 */
import {
  OPERATIONAL_SETTING_KEYS,
  type OperationalSettingKey,
} from '@app/contracts';

export type OperationalSettingValues = Readonly<
  Record<OperationalSettingKey, number>
>;

/** The values that were hardcoded before B3/B8; the migration inserts the same defaults. */
export const DEFAULT_OPERATIONAL_SETTINGS: OperationalSettingValues = {
  DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.85,
  REDELIVERY_FEE_VND: 30_000,
};

const MIN_RATIO_PERCENT = 50;
const MAX_RATIO_PERCENT = 100;
const MAX_REDELIVERY_FEE_VND = 500_000;

export function isOperationalSettingKey(
  key: unknown,
): key is OperationalSettingKey {
  return (
    typeof key === 'string' &&
    (OPERATIONAL_SETTING_KEYS as readonly string[]).includes(key)
  );
}

/**
 * The value to store for `key`, or undefined when it is not allowed:
 * - DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.5 to 1.0 with at most 2 decimals;
 * - REDELIVERY_FEE_VND: an integer from 0 to 500000.
 */
export function normalizeOperationalSettingValue(
  key: OperationalSettingKey,
  value: unknown,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (key === 'DELIVERY_BOOKABLE_CAPACITY_RATIO') {
    const percent = Math.round(value * 100);
    if (
      Math.abs(value * 100 - percent) > 1e-9 ||
      percent < MIN_RATIO_PERCENT ||
      percent > MAX_RATIO_PERCENT
    )
      return undefined;
    return percent / 100;
  }
  return Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_REDELIVERY_FEE_VND
    ? value
    : undefined;
}

/** The ratio as a whole percent (0.85 -> 85), so capacity math stays in integers. */
export function capacityRatioPercent(ratio: number): number {
  return Math.round(ratio * 100);
}

/** Delivery bookings a day accepts: floor(total DRAFT trip capacity x ratio). */
export function bookableCapacity(totalCapacity: number, ratio: number): number {
  return Math.floor((totalCapacity * capacityRatioPercent(ratio)) / 100);
}
