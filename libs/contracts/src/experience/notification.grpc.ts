// gRPC contract for Experience platform notifications (internal), mirrors proto/experience/v1/notification.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const PLATFORM_NOTIFICATION_SERVICE_NAME = 'PlatformNotificationService';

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
  'MEMORY_INVITATION',
  // DATA-01 (WP-C3): the data export archive is ready; carries an absolute signed `downloadUrl`.
  'DATA_EXPORT_READY',
  // Phase 5 (decision N4): inbox-only events (no EMAIL delivery), emitted by the owning service
  // after an existing state transition. Commerce: payments, cancellations, refunds, design, quote.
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
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_DEDUPE_KEY_PATTERN = /^[A-Za-z0-9:._-]{1,160}$/;
export const NOTIFICATION_VARIABLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;
export const NOTIFICATION_MAX_VARIABLES = 20;
export const NOTIFICATION_MAX_VARIABLE_LENGTH = 500;
/** `downloadUrl` (DATA_EXPORT_READY) is an absolute signed URL and may be longer. */
export const NOTIFICATION_MAX_URL_VARIABLE_LENGTH = 2048;
export const NOTIFICATION_MAX_SCHEDULE_DAYS = 400;

export const NOTIFICATION_REASONS = {
  DEDUPE_CONFLICT: 'NOTIFICATION_DEDUPE_CONFLICT',
  LINK_NOT_CONFIGURED: 'NOTIFICATION_LINK_NOT_CONFIGURED',
} as const;

export interface EnqueueNotificationRequest {
  dedupeKey: string;
  notificationType: NotificationType;
  /**
   * Required for types with an EMAIL delivery. Inbox-only types (phase 5) ignore it and need a
   * recipientUserId or recipientCustomerIdentityId instead.
   */
  recipientEmail?: string;
  recipientUserId?: string;
  recipientCustomerIdentityId?: string;
  referenceType?: string;
  referenceId?: string;
  variables: Record<string, string>;
  scheduledAt?: string;
}

export interface EnqueueNotificationResponse {
  notificationId: string;
  status: string;
  created: boolean;
}

export interface GetNotificationDeliveryStatusRequest {
  notificationId: string;
  orderId: string;
}
export interface NotificationDeliveryStatus {
  status: string;
  sentAt?: string;
}

export interface PlatformNotificationServiceGrpcController {
  announceDeliveryTrip(
    request: AnnounceDeliveryTripRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  announceShipperDeliveryChange(
    request: AnnounceShipperDeliveryChangeRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  listOwnNotifications(
    request: ListOwnNotificationsRequest,
  ): Promise<ListOwnNotificationsResponse>;
  markOwnNotificationRead(
    request: MarkOwnNotificationReadRequest,
  ): Promise<InAppNotification>;
  markAllOwnNotificationsRead(
    request: MarkAllOwnNotificationsReadRequest,
  ): Promise<MarkAllOwnNotificationsReadResponse>;
  getOwnNotification(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification>;
  countOwnUnreadNotifications(
    request: CountOwnUnreadNotificationsRequest,
  ): Promise<CountOwnUnreadNotificationsResponse>;
  markOwnNotificationUnread(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification>;
  deleteOwnNotification(
    request: OwnNotificationRequest,
  ): Promise<DeleteOwnNotificationResponse>;
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus>;
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Promise<EnqueueNotificationResponse>;
  registerOwnPushDevice(
    request: RegisterOwnPushDeviceRequest,
  ): Promise<OwnPushDevice>;
  unregisterOwnPushDevice(
    request: UnregisterOwnPushDeviceRequest,
  ): Promise<UnregisterOwnPushDeviceResponse>;
}

export interface InAppNotification {
  notificationId: string;
  notificationType: string;
  title: string;
  body: string;
  referenceType?: string;
  referenceId?: string;
  createdAt: string;
  readAt?: string;
  /** Relative in-app path from the template actionPath, when there is one. */
  actionPath?: string;
}

export interface AnnounceDeliveryTripRequest {
  tripId: string;
  shipperUserId: string;
  date: string;
}
export interface AnnounceDeliveryTripResponse {
  notificationId: string;
}
/** In-app notices to the shipper after Operations changed their trip or delivery (Q09). */
export const SHIPPER_DELIVERY_CHANGE_TYPES = [
  'DELIVERY_RESCHEDULED',
  'DELIVERY_TRIP_REASSIGNED',
  'DELIVERY_ASSIGNMENT_REVOKED',
] as const;
export type ShipperDeliveryChangeType =
  (typeof SHIPPER_DELIVERY_CHANGE_TYPES)[number];
export interface AnnounceShipperDeliveryChangeRequest {
  changeType: ShipperDeliveryChangeType;
  shipperUserId: string;
  tripId: string;
  /** Trip date, YYYY-MM-DD. */
  date: string;
  /** Required for DELIVERY_ASSIGNMENT_REVOKED. */
  deliveryId?: string;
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
export interface DeleteOwnNotificationResponse {
  notificationId: string;
}
export interface MarkAllOwnNotificationsReadRequest {
  actor: VerifiedActor;
}
export interface MarkAllOwnNotificationsReadResponse {
  /** Notifications that changed from unread to read by this call (0 on a repeat). */
  markedCount: number;
}
export interface MarkOwnNotificationReadRequest {
  actor: VerifiedActor;
  notificationId: string;
}
export interface InAppNotificationClient {
  announceDeliveryTrip(
    request: AnnounceDeliveryTripRequest,
    metadata?: Metadata,
  ): Observable<AnnounceDeliveryTripResponse>;
  announceShipperDeliveryChange(
    request: AnnounceShipperDeliveryChangeRequest,
    metadata?: Metadata,
  ): Observable<AnnounceDeliveryTripResponse>;
  listOwnNotifications(
    request: ListOwnNotificationsRequest,
    metadata?: Metadata,
  ): Observable<ListOwnNotificationsResponse>;
  markOwnNotificationRead(
    request: MarkOwnNotificationReadRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  markAllOwnNotificationsRead(
    request: MarkAllOwnNotificationsReadRequest,
    metadata?: Metadata,
  ): Observable<MarkAllOwnNotificationsReadResponse>;
  getOwnNotification(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  countOwnUnreadNotifications(
    request: CountOwnUnreadNotificationsRequest,
    metadata?: Metadata,
  ): Observable<CountOwnUnreadNotificationsResponse>;
  markOwnNotificationUnread(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<InAppNotification>;
  deleteOwnNotification(
    request: OwnNotificationRequest,
    metadata?: Metadata,
  ): Observable<DeleteOwnNotificationResponse>;
  registerOwnPushDevice(
    request: RegisterOwnPushDeviceRequest,
    metadata?: Metadata,
  ): Observable<OwnPushDevice>;
  unregisterOwnPushDevice(
    request: UnregisterOwnPushDeviceRequest,
    metadata?: Metadata,
  ): Observable<UnregisterOwnPushDeviceResponse>;
}

// Push devices (FCM, plan notification-realtime-push sections 5 and 7). The owner is always the
// verified actor; the token is write-only (never returned).
export const PUSH_DEVICE_PLATFORMS = ['IOS', 'ANDROID'] as const;
export type PushDevicePlatform = (typeof PUSH_DEVICE_PLATFORMS)[number];
/** App installation id: 8..100 chars of [A-Za-z0-9._:-]. */
export const PUSH_INSTALLATION_ID_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
/** FCM registration token: opaque printable ASCII without spaces. */
export const PUSH_FCM_TOKEN_PATTERN = /^[!-~]{20,4096}$/;
export const PUSH_APP_VERSION_MAX_LENGTH = 40;

export interface RegisterOwnPushDeviceRequest {
  actor: VerifiedActor;
  installationId: string;
  fcmToken: string;
  platform: PushDevicePlatform;
  appVersion?: string;
}
export interface OwnPushDevice {
  installationId: string;
  platform: PushDevicePlatform;
  appVersion?: string;
  /** Time of this registration (ISO-8601). */
  registeredAt: string;
}
export interface UnregisterOwnPushDeviceRequest {
  actor: VerifiedActor;
  installationId: string;
}
export interface UnregisterOwnPushDeviceResponse {
  installationId: string;
}

// Realtime inbox signals (plan notification-realtime-push section 6). Experience publishes them on the
// queue Redis Pub/Sub channel after the database write; the Gateway forwards each one only to the SSE
// streams of the matching recipient. A signal is a hint: clients re-read through REST.
export const NOTIFICATION_REALTIME_CHANNEL = 'memora:notifications:v1';

/** Who the signal is for: the inbox owner as stored on the notification (one or both ids). */
export interface NotificationRealtimeRecipient {
  userId?: string;
  customerIdentityId?: string;
}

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
    }
  | { type: 'notification.deleted'; data: { notificationId: string } };

export type NotificationRealtimeEventType = NotificationRealtimeEvent['type'];

export const NOTIFICATION_REALTIME_EVENT_TYPES: readonly NotificationRealtimeEventType[] =
  [
    'notification.created',
    'notification.read',
    'notification.unread',
    'notification.read_all',
    'notification.deleted',
  ];

/** Wire message on NOTIFICATION_REALTIME_CHANNEL (JSON). */
export type NotificationRealtimeMessage = NotificationRealtimeEvent & {
  version: 1;
  recipient: NotificationRealtimeRecipient;
  occurredAt: string;
};
