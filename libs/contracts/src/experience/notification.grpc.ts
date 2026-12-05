// gRPC contract for Experience platform notifications (internal), mirrors proto/experience/v1/notification.proto.

import type { Metadata } from '@grpc/grpc-js';

export const PLATFORM_NOTIFICATION_SERVICE_NAME = 'PlatformNotificationService';

export const NOTIFICATION_TYPES = [
  'QC_PASSED_READY_TO_SCHEDULE',
  'FINAL_INVOICE_ISSUED',
  'UNCLAIMED_REMINDER',
  'UNCLAIMED_MANAGER_REVIEW',
  'DELIVERY_REMINDER_D3',
  'DELIVERY_REMINDER_D1',
  'DELIVERY_FAILED',
  'CLAIM_SERVICE_READY',
  'CLAIM_PICKUP_REMINDER',
  'CLAIM_PICKUP_MANAGER_REVIEW',
  'MEMORY_INVITATION',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_DEDUPE_KEY_PATTERN = /^[A-Za-z0-9:._-]{1,160}$/;
export const NOTIFICATION_VARIABLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;
export const NOTIFICATION_MAX_VARIABLES = 20;
export const NOTIFICATION_MAX_VARIABLE_LENGTH = 500;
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
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus>;
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Promise<EnqueueNotificationResponse>;
}
