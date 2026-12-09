/** Decision N6: keep notifications 180 days, configurable 30-730 (NOTIFICATION_RETENTION_DAYS). */
export const NOTIFICATION_RETENTION_DEFAULT_DAYS = 180;
export const NOTIFICATION_RETENTION_MIN_DAYS = 30;
export const NOTIFICATION_RETENTION_MAX_DAYS = 730;

/**
 * Source of the retention period. Today a fixed default; later wired to the central
 * configuration key NOTIFICATION_RETENTION_DAYS (platform.system_configurations).
 */
export interface NotificationRetentionPolicyPort {
  retentionDays(): Promise<number>;
}

export const NOTIFICATION_RETENTION_POLICY = Symbol(
  'NOTIFICATION_RETENTION_POLICY',
);

/** Out-of-range or non-integer values fall back into 30-730 (never below the minimum). */
export function clampRetentionDays(value: number): number {
  if (!Number.isFinite(value)) {
    return NOTIFICATION_RETENTION_DEFAULT_DAYS;
  }
  const days = Math.trunc(value);
  return Math.min(
    NOTIFICATION_RETENTION_MAX_DAYS,
    Math.max(NOTIFICATION_RETENTION_MIN_DAYS, days),
  );
}
