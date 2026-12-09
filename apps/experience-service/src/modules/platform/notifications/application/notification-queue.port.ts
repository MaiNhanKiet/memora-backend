export interface NotificationDeliveryJob {
  /** platform.notification_deliveries.id (EMAIL delivery, or one PUSH delivery). */
  readonly deliveryId: string;
  /** Milliseconds until the job becomes due; 0 or less means now. */
  readonly delayMs: number;
}

/** Producer side of email (and push) delivery. Job data is the delivery id only, never content. */
export interface NotificationQueuePort {
  /** False when QUEUE_REDIS_* is not configured. */
  readonly available: boolean;
  /** Adds the job with jobId = delivery id; a second add of the same id is a no-op. */
  enqueue(job: NotificationDeliveryJob): Promise<void>;
}

export const NOTIFICATION_QUEUE_PORT = Symbol('NOTIFICATION_QUEUE_PORT');
