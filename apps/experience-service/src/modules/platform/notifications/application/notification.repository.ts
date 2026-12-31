import type {
  NotificationEmailStatus,
  OwnNotificationStatusFilter,
} from '@app/contracts';
import type { NotificationFacts } from '../domain/notification-catalog';
import type { InboxCursor } from '../domain/inbox-cursor';
import type { NotificationDraft } from '../domain/notification-request';

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');

export interface StoredNotification {
  readonly id: string;
  readonly userId: string;
  readonly notificationType: string;
  readonly title: string;
  readonly body: string;
  readonly actionPath?: string;
  readonly facts?: NotificationFacts;
  readonly attachmentAssetId?: string;
  readonly emailStatus: NotificationEmailStatus;
  readonly readAt?: Date;
  readonly createdAt: Date;
}

/** The event key belongs to a notice of another type. */
export class NotificationEventKeyConflictError extends Error {}
/** A recipient is not a `users` row. */
export class NotificationRecipientNotFoundError extends Error {}

export interface InboxChange {
  readonly item: StoredNotification;
  /** False on a repeat: nothing was written. */
  readonly changed: boolean;
}

/** `platform.notifications`. Every inbox method sees only the rows of `userId`. */
export interface NotificationRepository {
  /** One row per user. A user who already has the event keeps the first row. */
  create(
    draft: NotificationDraft,
    userIds: readonly string[],
    now: Date,
  ): Promise<{
    /** One per user, old or new. */
    readonly ids: readonly string[];
    readonly created: readonly StoredNotification[];
  }>;
  find(notificationId: string): Promise<StoredNotification | undefined>;
  findOwn(
    userId: string,
    notificationId: string,
  ): Promise<StoredNotification | undefined>;
  /** Newest first; reads one more row to know whether another page exists. */
  listAfter(
    userId: string,
    query: {
      readonly after: InboxCursor | undefined;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<{
    readonly items: readonly StoredNotification[];
    readonly hasMore: boolean;
  }>;
  listPage(
    userId: string,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<{
    readonly items: readonly StoredNotification[];
    readonly total: number;
  }>;
  countUnread(userId: string): Promise<number>;
  /** `readAt` null: back to unread. Undefined when it is not a notice of this user. */
  setRead(
    userId: string,
    notificationId: string,
    readAt: Date | null,
  ): Promise<InboxChange | undefined>;
  /** How many changed to read. */
  markAllRead(userId: string, readAt: Date): Promise<number>;
}
