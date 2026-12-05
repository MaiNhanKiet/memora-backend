export interface NotificationDeliveryJob {
  readonly notificationId: string;
  /** Milliseconds until the job becomes due; 0 or less means now. */
  readonly delayMs: number;
}

/** Producer side of email delivery. Job data is the notification id only, never content. */
export interface NotificationQueuePort {
  /** False when QUEUE_REDIS_* is not configured. */
  readonly available: boolean;
  /** Adds the job with jobId = notification id; a second add of the same id is a no-op. */
  enqueue(job: NotificationDeliveryJob): Promise<void>;
}

export const NOTIFICATION_QUEUE_PORT = Symbol('NOTIFICATION_QUEUE_PORT');
