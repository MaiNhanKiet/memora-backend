import type { NotificationRealtimeMessage } from '@app/contracts';

/**
 * Publishes one realtime inbox signal (Redis Pub/Sub channel NOTIFICATION_REALTIME_CHANNEL).
 * Only the outbox dispatcher calls it: writers put the signal in the outbox, in the same
 * transaction as the change.
 */
export interface NotificationRealtimePublisherPort {
  /** False when QUEUE_REDIS_* is not configured (signals are dropped). */
  readonly available: boolean;
  publish(message: NotificationRealtimeMessage): Promise<void>;
}

export const NOTIFICATION_REALTIME_PUBLISHER = Symbol(
  'NOTIFICATION_REALTIME_PUBLISHER',
);
