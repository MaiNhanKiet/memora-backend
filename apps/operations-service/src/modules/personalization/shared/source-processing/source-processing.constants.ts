import { memoraQueueName } from '@app/queue';

/** BullMQ queue owned by Operations personalization (PERSO-013, D-P-09). */
export const SOURCE_PROCESSING_QUEUE = memoraQueueName(
  'personalization',
  'source-processing',
);
export const SOURCE_PROCESSING_JOB_NAME = 'process';
export const SOURCE_PROCESSING_BACKOFF_TYPE = 'source-processing';

/** One run plus three retries (docs/api/personalization/processing-worker.md section 3). */
export const SOURCE_PROCESSING_ATTEMPTS = 4;
/** Delay before retry 1, 2 and 3: 30 s, 2 min, 8 min. */
export const SOURCE_PROCESSING_RETRY_DELAYS_MS = [30_000, 120_000, 480_000];

/** Python calls block, so only a few run at once. */
export const SOURCE_PROCESSING_CONCURRENCY = 2;

export const FINGERPRINT_TIMEOUT_MS = 60_000;
export const SOUNDWAVE_TIMEOUT_MS = 90_000;
export const RENDER_TIMEOUT_MS = 30_000;
export const STYLES_TIMEOUT_MS = 10_000;
/** render-crop vectorises a 2048 px image; kept below the 60 s artwork transaction timeout. */
export const CROP_TIMEOUT_MS = 45_000;

/** AR scannability check on a save (A2): the customer's save never waits longer than this. */
export const AR_CHECK_TIMEOUT_MS = 5_000;
/** AR target: runs after the Work Order commit, off the request path. */
export const AR_TARGET_TIMEOUT_MS = 30_000;
/** AR scan of one camera frame (a person is waiting with the camera open). */
export const AR_SCAN_TIMEOUT_MS = 10_000;

/** Output prefix every worker request uses (contract section 4). */
export function sourceOutputPrefix(
  sourceType: 'FINGERPRINT' | 'SOUNDWAVE',
  orderId: string,
  sourceId: string,
): string {
  const folder = sourceType === 'SOUNDWAVE' ? 'soundwave' : 'fingerprint';
  return `personalization/${folder}/${orderId}/selected/${sourceId}/`;
}

export const SOUNDWAVE_SEGMENT_DURATION_MS = 3000;

export const FailureCode = {
  WORKER_UNAVAILABLE: 'WORKER_UNAVAILABLE',
  WORKER_UNAUTHORIZED: 'WORKER_UNAUTHORIZED',
  WAVECODE_EXHAUSTED: 'WAVECODE_EXHAUSTED',
  SOURCE_INVALID: 'SOURCE_INVALID',
  /** The consent of the source was revoked before the job wrote its result. */
  CONSENT_NOT_ACCEPTED: 'CONSENT_NOT_ACCEPTED',
} as const;

/** The job could not be queued (Redis down): nothing was processed, a retry costs nothing. */
export const QUEUE_UNAVAILABLE_FAILURE_CODE = 'QUEUE_UNAVAILABLE';
