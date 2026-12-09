/**
 * Serialises the decision-and-publish step of one capture session (FP-03b): two staff
 * requests with different request ids must not both issue the same attempt number.
 */
export interface CaptureSessionLock {
  /** Runs `work` while holding the exclusive lock of the session; the lock is released after it settles. */
  runExclusive<T>(sessionId: string, work: () => Promise<T>): Promise<T>;
}

export const CAPTURE_SESSION_LOCK = Symbol('CAPTURE_SESSION_LOCK');
