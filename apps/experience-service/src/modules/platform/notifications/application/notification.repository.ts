export type NotificationStatus = 'PENDING' | 'SENT' | 'READ' | 'FAILED';

export interface NotificationRecord {
  readonly id: string;
  readonly notificationType: string;
  readonly recipientEmail: string | null;
  readonly title: string;
  readonly body: string;
  readonly status: string;
  readonly scheduledAt: Date | null;
  readonly referenceType?: string;
  readonly referenceId?: string;
  readonly sentAt?: Date;
  readonly attemptCount: number;
  readonly createdAt: Date;
}

export interface NewNotification {
  readonly dedupeKey: string;
  readonly notificationType: string;
  readonly recipientEmail: string;
  readonly recipientUserId: string | undefined;
  readonly recipientCustomerIdentityId: string | undefined;
  readonly referenceType: string | undefined;
  readonly referenceId: string | undefined;
  readonly title: string;
  readonly body: string;
  readonly scheduledAt: Date;
}

export interface SweepableNotification {
  readonly id: string;
  readonly scheduledAt: Date | null;
}

/** A row with the same dedupe_key already exists (unique violation). */
export class NotificationDuplicateError extends Error {
  constructor() {
    super('Notification dedupe key already exists');
    this.name = 'NotificationDuplicateError';
  }
}

export interface NotificationRepository {
  /** Inserts channel EMAIL, status PENDING. Throws NotificationDuplicateError on a dedupe clash. */
  insert(input: NewNotification): Promise<NotificationRecord>;
  findById(id: string): Promise<NotificationRecord | undefined>;
  findByDedupeKey(dedupeKey: string): Promise<NotificationRecord | undefined>;
  /** attempt_count + 1 only while the row is PENDING. Returns the updated row, else undefined. */
  claimAttempt(id: string): Promise<NotificationRecord | undefined>;
  /** PENDING -> SENT. False when the row was not PENDING any more. */
  markSent(id: string, sentAt: Date): Promise<boolean>;
  /** PENDING -> FAILED with a short code. False when the row was not PENDING any more. */
  markFailed(id: string, reason: string): Promise<boolean>;
  /**
   * PENDING email rows that are due (scheduled_at null or <= now), created before
   * `createdBefore`, with attempt_count < maxAttempts. Oldest first.
   */
  findSweepable(query: {
    readonly now: Date;
    readonly createdBefore: Date;
    readonly maxAttempts: number;
    readonly limit: number;
  }): Promise<readonly SweepableNotification[]>;
}

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');
