/**
 * Source of the audit retention in days (`AUDIT_LOG_RETENTION_DAYS`, plan B3). Part A (central
 * configuration) will provide an adapter reading the configuration; until it is wired, the
 * default adapter answers 365. The purge clamps the value to 90..1825 whatever the source says.
 */
export interface AuditRetentionPolicyPort {
  retentionDays(): Promise<number>;
}

export const AUDIT_RETENTION_POLICY = Symbol('AUDIT_RETENTION_POLICY');
