// gRPC contract for Experience platform notifications (internal), mirrors proto/experience/v1/notification.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const PLATFORM_NOTIFICATION_SERVICE_NAME = 'PlatformNotificationService';

/** Texts, links and "sends an email or not": Experience `notification-catalog.ts`. */
export const NOTIFICATION_TYPES = [
  'QC_PASSED_READY_TO_SCHEDULE',
  'FINAL_INVOICE_ISSUED',
  'UNCLAIMED_REMINDER',
  'UNCLAIMED_EXTENSION_REMINDER',
  'UNCLAIMED_MANAGER_REVIEW',
  'DELIVERY_DATE_CONFIRMED',
  'DELIVERY_DATE_RELEASED',
  'DELIVERY_REBOOK',
  'DELIVERY_DEPARTED',
  'DELIVERY_ETA_NEAR',
  'DELIVERY_ETA_CHANGED',
  'DELIVERY_PICKUP_READY',
  'DELIVERY_REMINDER_D3',
  'DELIVERY_REMINDER_D1',
  'DELIVERY_FAILED',
  // B2: hold reminder 12 hours before the unpaid booking is released.
  'DELIVERY_HOLD_REMINDER',
  // B5: the Store removed the booking; the customer chooses a new date for free.
  'DELIVERY_STORE_UNSCHEDULED',
  // 04b (decision 10/12/2026): the customer declined the D-1 window; choose a new date for free,
  // or (after the last allowed decline) collect the ring at the Store.
  'DELIVERY_DECLINED_REBOOK',
  'DELIVERY_DECLINE_PICKUP_READY',
  // B11: a home delivery without a valid booking for 30 days (one order, or the first-run summary).
  'DELIVERY_UNBOOKED_MANAGER_REVIEW',
  'DELIVERY_UNBOOKED_MANAGER_SUMMARY',
  'CLAIM_SERVICE_READY',
  'CLAIM_PICKUP_REMINDER',
  'CLAIM_PICKUP_MANAGER_REVIEW',
  'CLAIM_SLA_OVERDUE',
  // Commerce: payments, cancellations, refunds, design, quote.
  'PAYMENT_SUCCEEDED',
  'ORDER_PAYMENT_EXPIRED',
  'ORDER_CANCELLED',
  'ORDER_CANCELLATION_APPROVED',
  'ORDER_CANCELLATION_REJECTED',
  'REFUND_PAID',
  'DESIGN_APPROVED',
  'DESIGN_CHANGES_REQUESTED',
  'FINAL_QUOTE_READY',
  // Operations production: to the customer, to the assigned jeweler.
  'ORDER_IN_PRODUCTION',
  'WORK_ORDER_ASSIGNED',
  'QC_REWORK_REQUIRED',
  'PRODUCTION_INCIDENT_RESOLVED',
  // Operations delivery: to the shipper, after a trip or delivery assigned to them changed.
  'DELIVERY_TRIP_ASSIGNED',
  'DELIVERY_RESCHEDULED',
  'DELIVERY_TRIP_REASSIGNED',
  'DELIVERY_ASSIGNMENT_REVOKED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_EVENT_KEY_PATTERN = /^[A-Za-z0-9:._-]{1,160}$/;
export const NOTIFICATION_VARIABLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;
export const NOTIFICATION_MAX_VARIABLES = 20;
export const NOTIFICATION_MAX_VARIABLE_LENGTH = 500;

/** `platform.notifications.email_status`. */
export const NOTIFICATION_EMAIL_STATUSES = [
  'NONE',
  'PENDING',
  'SENT',
  'FAILED',
] as const;
export type NotificationEmailStatus =
  (typeof NOTIFICATION_EMAIL_STATUSES)[number];

export interface EnqueueNotificationRequest {
  /** One key per event: the same key never reaches a person twice. */
  eventKey: string;
  notificationType: NotificationType;
  /** `users.id`. Exactly one of `userId` and `roleCode`. */
  userId?: string;
  /** Every ACTIVE user of this role, for example MANAGER. */
  roleCode?: string;
  variables: Record<string, string>;
}

export interface EnqueueNotificationResponse {
  /** One per recipient. Empty when nobody active has the role. */
  notificationIds: string[];
  createdCount: number;
}

export interface GetNotificationDeliveryStatusRequest {
  notificationId: string;
}
export interface NotificationDeliveryStatus {
  status: NotificationEmailStatus;
  /** SENT and NONE: when the notice was created. */
  sentAt?: string;
}

export interface InAppNotification {
  notificationId: string;
  notificationType: string;
  title: string;
  body: string;
  /** Relative path of the page to open, when there is one. */
  actionPath?: string;
  createdAt: string;
  readAt?: string;
}

/** Why a test notice has no email. Any other reason is the error code of the provider. */
export const TEST_EMAIL_REASONS = {
  APP_ONLY_TYPE: 'APP_ONLY_TYPE',
  NOT_CONFIGURED: 'EMAIL_NOT_CONFIGURED',
  NO_VERIFIED_EMAIL: 'NO_VERIFIED_EMAIL',
} as const;
export interface SendTestNotificationRequest {
  /** Also the only recipient. */
  actor: VerifiedActor;
  notificationType: string;
}
export interface SendTestNotificationResponse {
  notification: InAppNotification;
  emailStatus: NotificationEmailStatus;
  /** Set when `emailStatus` is not SENT. */
  emailReason?: string;
}

export interface ListOwnNotificationsRequest {
  actor: VerifiedActor;
  page: number;
  limit: number;
  /** Only notifications not read yet. */
  unreadOnly?: boolean;
  /** Cursor paging (page 0): opaque cursor from the previous `nextCursor`. */
  cursor?: string;
  /** `unread` or `read`; absent lists both. */
  status?: OwnNotificationStatusFilter;
}
export const OWN_NOTIFICATION_STATUS_FILTERS = ['unread', 'read'] as const;
export type OwnNotificationStatusFilter =
  (typeof OWN_NOTIFICATION_STATUS_FILTERS)[number];
export interface ListOwnNotificationsResponse {
  items: InAppNotification[];
  /** Offset paging only (deprecated `page`); 0 in cursor paging. */
  total: number;
  /** All unread notifications of the actor, whatever the filter and page. */
  unreadCount: number;
  /** Cursor paging: set when another page exists. */
  nextCursor?: string;
}
export interface OwnNotificationRequest {
  actor: VerifiedActor;
  notificationId: string;
}
export interface CountOwnUnreadNotificationsRequest {
  actor: VerifiedActor;
}
export interface CountOwnUnreadNotificationsResponse {
  unreadCount: number;
}
export interface MarkAllOwnNotificationsReadRequest {
  actor: VerifiedActor;
}
export interface MarkAllOwnNotificationsReadResponse {
  /** Notifications that changed from unread to read by this call (0 on a repeat). */
  markedCount: number;
}

export interface PlatformNotificationServiceGrpcController {
  listOwnNotifications(
    request: ListOwnNotificationsRequest,
  ): Promise<ListOwnNotificationsResponse>;
  getOwnNotification(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification>;
  countOwnUnreadNotifications(
    request: CountOwnUnreadNotificationsRequest,
  ): Promise<CountOwnUnreadNotificationsResponse>;
  markOwnNotificationRead(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification>;
  markOwnNotificationUnread(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification>;
  markAllOwnNotificationsRead(
    request: MarkAllOwnNotificationsReadRequest,
  ): Promise<MarkAllOwnNotificationsReadResponse>;
  enqueueNotification(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse>;
  sendTestNotification(
    request: SendTestNotificationRequest,
  ): Promise<SendTestNotificationResponse>;
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus>;
}

/** The RPCs used by the Gateway. */
export interface InAppNotificationClient {
  listOwnNotifications(
    request: ListOwnNotificationsRequest,
    metadata?: Metadata,
  ): Observable<ListOwnNotificationsResponse>;
  getOwnNotification(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  countOwnUnreadNotifications(
    request: CountOwnUnreadNotificationsRequest,
    metadata?: Metadata,
  ): Observable<CountOwnUnreadNotificationsResponse>;
  markOwnNotificationRead(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  markOwnNotificationUnread(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  markAllOwnNotificationsRead(
    request: MarkAllOwnNotificationsReadRequest,
    metadata?: Metadata,
  ): Observable<MarkAllOwnNotificationsReadResponse>;
  sendTestNotification(
    request: SendTestNotificationRequest,
    metadata?: Metadata,
  ): Observable<SendTestNotificationResponse>;
}

/** The sending RPCs, used by the services where the event happens. */
export interface NotificationSenderClient {
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Observable<EnqueueNotificationResponse>;
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
    metadata?: Metadata,
  ): Observable<NotificationDeliveryStatus>;
}

// Realtime inbox signals. Experience publishes them on the queue Redis Pub/Sub channel after the
// database write; the Gateway forwards each one only to the SSE streams of that user. A signal is
// a hint: clients re-read through REST.
export const NOTIFICATION_REALTIME_CHANNEL = 'memora:notifications:v2';

export type NotificationRealtimeEvent =
  | {
      type: 'notification.created';
      data: {
        notificationId: string;
        notificationType: string;
        title: string;
        createdAt: string;
      };
    }
  | {
      type: 'notification.read';
      data: { notificationId: string; readAt: string };
    }
  | { type: 'notification.unread'; data: { notificationId: string } }
  | {
      type: 'notification.read_all';
      data: { readAt: string; markedCount: number };
    };

export type NotificationRealtimeEventType = NotificationRealtimeEvent['type'];

export const NOTIFICATION_REALTIME_EVENT_TYPES: readonly NotificationRealtimeEventType[] =
  [
    'notification.created',
    'notification.read',
    'notification.unread',
    'notification.read_all',
  ];

/** Wire message on NOTIFICATION_REALTIME_CHANNEL (JSON). */
export type NotificationRealtimeMessage = NotificationRealtimeEvent & {
  version: 2;
  /** `users.id` of the inbox owner. */
  userId: string;
  occurredAt: string;
};
