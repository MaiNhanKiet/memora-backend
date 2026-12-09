/** DATA-01 (WP-C3): one job per START or RESUME; the id makes a double enqueue a no-op. */
export interface DataRightsExecutionJob {
  readonly caseId: string;
  readonly attempt: number;
  /** Request revision after the decision that queued the job. */
  readonly revision: number;
}

/** `data-rights-{caseId}-{attempt}-{revision}` (BullMQ refuses a colon). */
export function dataRightsJobId(job: DataRightsExecutionJob): string {
  return `data-rights-${job.caseId}-${job.attempt}-${job.revision}`;
}

export interface DataRightsQueuePort {
  /** False when QUEUE_REDIS_* is not configured: START answers 503 before any change. */
  readonly available: boolean;
  enqueue(job: DataRightsExecutionJob): Promise<void>;
}

export const DATA_RIGHTS_QUEUE_PORT = Symbol('DATA_RIGHTS_QUEUE_PORT');
