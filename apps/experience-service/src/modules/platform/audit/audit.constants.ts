/** Jobs processed in parallel per instance; each job is one small insert. */
export const PLATFORM_AUDIT_WORKER_CONCURRENCY = 5;

export const AUDIT_ACTION_MAX_LENGTH = 100;
export const AUDIT_ENTITY_TYPE_MAX_LENGTH = 50;
export const AUDIT_FIELD_MAX_LENGTH = 100;

/** `changes` larger than this is replaced by a marker. */
export const AUDIT_CHANGES_MAX_BYTES = 16 * 1024;
