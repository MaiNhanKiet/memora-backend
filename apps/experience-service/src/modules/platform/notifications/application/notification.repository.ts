import type { NotificationRealtimeMessage } from '@app/contracts';
import type { NotificationNavigationData } from '../domain/notification-inbox-policy';

/** Status of one channel delivery (platform.notification_deliveries.status). */
export type NotificationDeliveryStatus =
  'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export type NotificationDeliveryChannel = 'EMAIL' | 'PUSH';

export interface EmailDeliveryRecord {
  readonly id: string;
  readonly status: string;
  readonly attemptCount: number;
  readonly scheduledAt: Date | null;
  readonly sentAt?: Date;
}

/** One inbox notification (platform.notifications) with its EMAIL delivery, when it has one. */
export interface NotificationRecord {
  readonly id: string;
  readonly eventId: string;
  readonly notificationType: string;
  readonly recipientEmail: string | null;
  readonly recipientUserId?: string;
  readonly recipientCustomerIdentityId?: string;
  readonly title: string;
  readonly body: string;
  readonly referenceType?: string;
  readonly referenceId?: string;
  readonly inboxVisible: boolean;
  readonly createdAt: Date;
  readonly emailDelivery?: EmailDeliveryRecord;
}

/** Delivery channels of one new notification, decided by the use case. */
export interface NotificationChannels {
  /** One EMAIL delivery to recipientEmail. */
  readonly email: boolean;
  /** One PUSH delivery per active device of the recipient (inbox notifications, push enabled). */
  readonly push: boolean;
}

export interface NewNotification {
  /** Chosen by the use case so data_json can carry it. */
  readonly id: string;
  /** Caller dedupe key; also written to the legacy dedupe_key column. */
  readonly eventId: string;
  readonly notificationType: string;
  readonly recipientEmail: string | undefined;
  readonly recipientUserId: string | undefined;
  readonly recipientCustomerIdentityId: string | undefined;
  readonly referenceType: string | undefined;
  readonly referenceId: string | undefined;
  readonly title: string;
  readonly body: string;
  readonly inboxVisible: boolean;
  readonly data: NotificationNavigationData;
  readonly channels: NotificationChannels;
  /** notification.created signal for the inbox owner (outbox PUBLISH_CREATED), when in the inbox. */
  readonly realtime: NotificationRealtimeMessage | undefined;
  /** Due time of the EMAIL and PUSH deliveries. */
  readonly scheduledAt: Date;
  readonly createdAt: Date;
}

/** An EMAIL delivery claimed for one send attempt, with the content to send. */
export interface ClaimedEmailDelivery {
  readonly deliveryId: string;
  readonly notificationId: string;
  readonly recipientEmail: string | null;
  readonly title: string;
  readonly body: string;
  /** Attempts including this one. */
  readonly attemptCount: number;
}

/** A PUSH delivery claimed for one send attempt, with its device and notification. */
export interface ClaimedPushDelivery {
  readonly deliveryId: string;
  readonly notificationId: string;
  readonly notificationType: string;
  readonly title: string;
  readonly body: string;
  readonly referenceType: string | undefined;
  readonly referenceId: string | undefined;
  readonly recipientUserId: string | undefined;
  readonly recipientCustomerIdentityId: string | undefined;
  readonly notificationDeleted: boolean;
  /** Undefined when the device row is gone. */
  readonly device:
    | {
        readonly id: string;
        readonly userId: string;
        readonly customerIdentityId: string | undefined;
        readonly fcmToken: string;
        readonly active: boolean;
      }
    | undefined;
  /** Attempts including this one. */
  readonly attemptCount: number;
}

export interface SweepableDelivery {
  readonly deliveryId: string;
  readonly scheduledAt: Date | null;
}

/** A row with the same event_id / dedupe_key already exists (unique violation). */
export class NotificationDuplicateError extends Error {
  constructor() {
    super('Notification event id already exists');
    this.name = 'NotificationDuplicateError';
  }
}

export interface NotificationRepository {
  /**
   * One transaction: the notification, its deliveries (EMAIL; PUSH per active device of the
   * recipient) and their outbox rows (PUBLISH_CREATED, ENQUEUE_EMAIL, ENQUEUE_PUSH).
   * Throws NotificationDuplicateError when the event id exists; then nothing is written.
   */
  insert(input: NewNotification): Promise<NotificationRecord>;
  findById(id: string): Promise<NotificationRecord | undefined>;
  findByEventId(eventId: string): Promise<NotificationRecord | undefined>;
  /** EMAIL delivery id of a notification (jobs queued before deliveries existed). */
  findEmailDeliveryId(notificationId: string): Promise<string | undefined>;
  /** attempt_count + 1 only while the EMAIL delivery is PENDING. Undefined otherwise. */
  claimEmailAttempt(
    deliveryId: string,
  ): Promise<ClaimedEmailDelivery | undefined>;
  /** attempt_count + 1 only while the PUSH delivery is PENDING. Undefined otherwise. */
  claimPushAttempt(
    deliveryId: string,
  ): Promise<ClaimedPushDelivery | undefined>;
  /** PENDING -> SENT. False when the delivery was not PENDING any more. */
  markDeliverySent(
    deliveryId: string,
    sentAt: Date,
    providerMessageId?: string,
  ): Promise<boolean>;
  /** PENDING -> FAILED with a short code. False when the delivery was not PENDING any more. */
  markDeliveryFailed(deliveryId: string, reason: string): Promise<boolean>;
  /** PENDING -> SKIPPED with a short code. False when the delivery was not PENDING any more. */
  markDeliverySkipped(deliveryId: string, reason: string): Promise<boolean>;
  /**
   * Deactivates a push device whose token FCM rejected, only while it still has that token (a
   * token registered again in the meantime stays active).
   */
  deactivatePushDevice(
    deviceId: string,
    fcmToken: string,
    now: Date,
  ): Promise<boolean>;
  /**
   * PENDING deliveries of the channel that are due (scheduled_at null or <= now), created before
   * `createdBefore`, with attempt_count < maxAttempts. Oldest first.
   */
  findSweepableDeliveries(query: {
    readonly channel: NotificationDeliveryChannel;
    readonly now: Date;
    readonly createdBefore: Date;
    readonly maxAttempts: number;
    readonly limit: number;
  }): Promise<readonly SweepableDelivery[]>;
  /**
   * Hard-deletes up to `limit` notifications created before `createdBefore` that have no
   * PENDING delivery (deliveries and outbox rows cascade). Returns the number deleted.
   */
  deleteExpired(createdBefore: Date, limit: number): Promise<number>;
}

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');
