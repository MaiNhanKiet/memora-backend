import type { NotificationRealtimeMessage } from '@app/contracts';

/**
 * Publishes one realtime inbox signal (Redis Pub/Sub channel NOTIFICATION_REALTIME_CHANNEL).
 * Phase 2 publishes directly after the database write; phase 4 replaces the adapter with an
 * outbox writer, so callers depend on this port only.
 */
export interface NotificationRealtimePublisherPort {
  /** False when QUEUE_REDIS_* is not configured (signals are dropped). */
  readonly available: boolean;
  publish(message: NotificationRealtimeMessage): Promise<void>;
}

export const NOTIFICATION_REALTIME_PUBLISHER = Symbol(
  'NOTIFICATION_REALTIME_PUBLISHER',
);
