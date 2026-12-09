/** Plan platform-audit-and-configurations B2/B3. */

/** Jobs processed in parallel per instance; each job is one small insert. */
export const PLATFORM_AUDIT_WORKER_CONCURRENCY = 5;

/** Retention (`AUDIT_LOG_RETENTION_DAYS` of the central configuration, part A). */
export const AUDIT_LOG_RETENTION_DEFAULT_DAYS = 365;
export const AUDIT_LOG_RETENTION_MIN_DAYS = 90;
export const AUDIT_LOG_RETENTION_MAX_DAYS = 1825;

/** Daily purge, first run a few minutes after boot; rows go in bounded batches. */
export const AUDIT_RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AUDIT_RETENTION_FIRST_RUN_DELAY_MS = 5 * 60 * 1000;
export const AUDIT_RETENTION_BATCH_SIZE = 1000;
export const AUDIT_RETENTION_MAX_BATCHES_PER_RUN = 200;

/** A stored JSON column larger than this is replaced by a marker (producers already cap it). */
export const AUDIT_JSON_MAX_BYTES = 16 * 1024;
