/**
 * Source of the audit retention in days (`AUDIT_LOG_RETENTION_DAYS`, plan B3), read from the
 * central configuration. The purge clamps the value to 90..1825 whatever the source says.
 */
export interface AuditRetentionPolicyPort {
  retentionDays(): Promise<number>;
}

export const AUDIT_RETENTION_POLICY = Symbol('AUDIT_RETENTION_POLICY');
