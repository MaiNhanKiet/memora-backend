export const PICKUP_NOTIFICATIONS = Symbol('PICKUP_NOTIFICATIONS');

export const PICKUP_EMAIL_TYPES = [
  'PICKUP_READY_EMAIL',
  'PICKUP_INVOICE_EMAIL',
  'PICKUP_REMINDER_3',
  'PICKUP_REMINDER_7',
  'PICKUP_REMINDER_14',
  'PICKUP_REVIEW_30',
] as const;
export type PickupEmailEventType = (typeof PICKUP_EMAIL_TYPES)[number];

export interface PickupEmailEvent {
  readonly id: string;
  readonly orderId: string;
  readonly eventType: PickupEmailEventType;
}

export interface PickupNotificationRepository {
  claimDue(now: Date, retryAt: Date): Promise<PickupEmailEvent[]>;
  defer(event: PickupEmailEvent, dueAt: Date): Promise<void>;
  finish(event: PickupEmailEvent, now: Date): Promise<void>;
  hasHandover(orderId: string): Promise<boolean>;
  markInvitationSent(
    event: PickupEmailEvent,
    notificationId: string,
    sentAt: Date,
  ): Promise<void>;
  openReview(event: PickupEmailEvent, now: Date): Promise<void>;
}
