/**
 * B3 (Leader decision 2026-12-09): bookable delivery capacity. Pure rules: no Nest, Prisma or gRPC.
 * The ratio is the central configuration DELIVERY_BOOKABLE_CAPACITY_RATIO (Experience
 * platform.system_configurations, read through SystemConfigurationReader).
 */

/** The ratio as a whole percent (0.85 -> 85), so capacity math stays in integers. */
export function capacityRatioPercent(ratio: number): number {
  return Math.round(ratio * 100);
}

/** Delivery bookings a day accepts: floor(total DRAFT trip capacity x ratio). */
export function bookableCapacity(totalCapacity: number, ratio: number): number {
  return Math.floor((totalCapacity * capacityRatioPercent(ratio)) / 100);
}
