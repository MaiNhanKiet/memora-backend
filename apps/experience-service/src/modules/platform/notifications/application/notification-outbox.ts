import { Injectable } from '@nestjs/common';
import {
  NOTIFICATION_REALTIME_EVENT_TYPES,
  type NotificationRealtimeMessage,
} from '@app/contracts';
import {
  OUTBOX_BACKOFF_BASE_MS,
  OUTBOX_BACKOFF_MAX_MS,
} from './notification.constants';

/** platform.notification_outbox.kind */
export const NOTIFICATION_OUTBOX_KINDS = [
  'PUBLISH_CREATED',
  'PUBLISH_STATE',
  'ENQUEUE_EMAIL',
  'ENQUEUE_PUSH',
] as const;
export type NotificationOutboxKind = (typeof NOTIFICATION_OUTBOX_KINDS)[number];

/**
 * One side effect of a notification write, stored in the same transaction as the write (plan
 * section 8). The dispatcher performs it later: a Redis publish or a BullMQ enqueue.
 */
export type NotificationOutboxEntry =
  | {
      readonly kind: 'PUBLISH_CREATED' | 'PUBLISH_STATE';
      /** Unset for read-all (several notifications). */
      readonly notificationId: string | undefined;
      readonly message: NotificationRealtimeMessage;
    }
  | {
      readonly kind: 'ENQUEUE_EMAIL' | 'ENQUEUE_PUSH';
      readonly notificationId: string;
      readonly deliveryId: string;
      /** The job is delayed until this time (scheduled notifications). */
      readonly dueAt: Date;
    };

/**
 * payload_json of an outbox row: delivery ids, or the realtime signal as it is published (ids,
 * type and title). Never the recipient email address nor the email or push body.
 */
export function outboxPayload(
  entry: NotificationOutboxEntry,
): Record<string, unknown> {
  if ('message' in entry) {
    return { message: entry.message };
  }
  return { deliveryId: entry.deliveryId, dueAt: entry.dueAt.toISOString() };
}

/** A row claimed by one dispatcher until its lease ends. */
export interface ClaimedOutboxRow {
  readonly id: string;
  readonly kind: string;
  readonly notificationId: string | null;
  readonly payload: unknown;
  /** Attempts before this one. */
  readonly attempts: number;
}

/** Reads a claimed row back into an entry; undefined when the stored payload is not valid. */
export function parseOutboxRow(
  row: ClaimedOutboxRow,
): NotificationOutboxEntry | undefined {
  const payload = asRecord(row.payload);
  if (payload === undefined) return undefined;
  if (row.kind === 'PUBLISH_CREATED' || row.kind === 'PUBLISH_STATE') {
    const message = asRecord(payload.message);
    if (
      message === undefined ||
      message.version !== 1 ||
      typeof message.type !== 'string' ||
      !(NOTIFICATION_REALTIME_EVENT_TYPES as readonly string[]).includes(
        message.type,
      ) ||
      asRecord(message.recipient) === undefined
    ) {
      return undefined;
    }
    return {
      kind: row.kind,
      notificationId: row.notificationId ?? undefined,
      message: message as unknown as NotificationRealtimeMessage,
    };
  }
  if (row.kind === 'ENQUEUE_EMAIL' || row.kind === 'ENQUEUE_PUSH') {
    const dueAt =
      typeof payload.dueAt === 'string' ? new Date(payload.dueAt) : undefined;
    if (
      typeof payload.deliveryId !== 'string' ||
      row.notificationId === null ||
      dueAt === undefined ||
      Number.isNaN(dueAt.getTime())
    ) {
      return undefined;
    }
    return {
      kind: row.kind,
      notificationId: row.notificationId,
      deliveryId: payload.deliveryId,
      dueAt,
    };
  }
  return undefined;
}

/** Delay before retry number `attempts` + 1: 5 s, 10 s, 20 s ... capped at 10 minutes. */
export function outboxBackoffMs(attempts: number): number {
  const exponent = Math.max(0, Math.min(attempts - 1, 20));
  return Math.min(
    OUTBOX_BACKOFF_MAX_MS,
    OUTBOX_BACKOFF_BASE_MS * 2 ** exponent,
  );
}

export interface NotificationOutboxSummary {
  readonly pending: number;
  readonly failed: number;
  /** FAILED deliveries (EMAIL and PUSH) updated since `since`. */
  readonly failedDeliveries: number;
}

export interface NotificationOutboxRepository {
  /**
   * Locks up to `limit` due PENDING rows of the given kinds for `workerId` until now + `leaseMs`
   * (FOR UPDATE SKIP LOCKED: concurrent dispatchers never claim the same row). A row whose lease
   * ended is claimable again.
   */
  claim(input: {
    readonly workerId: string;
    readonly leaseMs: number;
    readonly limit: number;
    readonly kinds: readonly NotificationOutboxKind[];
  }): Promise<readonly ClaimedOutboxRow[]>;
  /** PENDING -> DONE, only while `workerId` holds the lease. */
  complete(id: string, workerId: string, now: Date): Promise<boolean>;
  /** Records the failed attempt and releases the row until `availableAt` (still PENDING). */
  retryLater(
    id: string,
    workerId: string,
    input: {
      readonly attempts: number;
      readonly availableAt: Date;
      readonly error: string;
    },
  ): Promise<boolean>;
  /** PENDING -> FAILED (no more automatic attempts). */
  fail(
    id: string,
    workerId: string,
    input: { readonly attempts: number; readonly error: string },
  ): Promise<boolean>;
  /** Deletes up to `limit` DONE rows processed before `before`. Returns the number deleted. */
  purgeDone(before: Date, limit: number): Promise<number>;
  summary(since: Date): Promise<NotificationOutboxSummary>;
}

export const NOTIFICATION_OUTBOX_REPOSITORY = Symbol(
  'NOTIFICATION_OUTBOX_REPOSITORY',
);

/**
 * In-process nudge after a committed write, so the dispatcher of this instance publishes at once
 * instead of at its next poll. Other instances still poll; nothing depends on the nudge.
 */
@Injectable()
export class NotificationOutboxWakeup {
  private listener: (() => void) | undefined;

  onWake(listener: (() => void) | undefined): void {
    this.listener = listener;
  }

  notify(): void {
    this.listener?.();
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
