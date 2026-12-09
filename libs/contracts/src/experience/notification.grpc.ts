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
  recipientEmail: string;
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
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus>;
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Promise<EnqueueNotificationResponse>;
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
}
export interface ListOwnNotificationsResponse {
  items: InAppNotification[];
  total: number;
  /** All unread notifications of the actor, whatever the filter and page. */
  unreadCount: number;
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
}
