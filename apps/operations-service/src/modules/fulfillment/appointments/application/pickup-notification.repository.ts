import type { DeliveryPoint } from './delivery-feasibility.port';

export const PICKUP_NOTIFICATIONS = Symbol('PICKUP_NOTIFICATIONS');

export const PICKUP_EMAIL_TYPES = [
  'PICKUP_READY_EMAIL',
  'HANDOVER_RECOVERY_BEGIN',
  'HANDOVER_RECOVERY_FINISH',
  'PICKUP_INVOICE_EMAIL',
  'DELIVERY_DATE_CONFIRMED',
  'DELIVERY_REMINDER_D3',
  'DELIVERY_REMINDER_D1',
  'DELIVERY_PAYMENT_CUTOFF',
  'DELIVERY_HOLD_REMINDER',
  'DELIVERY_UNBOOKED_ESCALATION',
  'DELIVERY_UNBOOKED_SUMMARY',
  'DELIVERY_FAILED_EMAIL',
  'DELIVERY_REBOOK_EMAIL',
  'DELIVERY_DEPARTED_EMAIL',
  'DELIVERY_ETA_RECALCULATE',
  'DELIVERY_ETA_NEAR',
  'DELIVERY_ETA_CHANGED',
  'DELIVERY_PICKUP_READY',
  'SHIPPER_TRIP_PUBLISHED',
  // Q09: in-app notices to the shipper of a published trip that Operations changed.
  'SHIPPER_DELIVERY_RESCHEDULED',
  'SHIPPER_ASSIGNMENT_REVOKED',
  'SHIPPER_TRIP_REASSIGNED',
  'PICKUP_REMINDER_3',
  'PICKUP_REMINDER_7',
  'PICKUP_REMINDER_14',
  'CLAIM_READY_EMAIL',
  'CLAIM_PICKUP_REMINDER_3',
  'CLAIM_PICKUP_REMINDER_7',
  'CLAIM_PICKUP_REMINDER_14',
  'CLAIM_PICKUP_REVIEW_30',
  'PICKUP_REVIEW_30',
  'UNCLAIMED_EXTENSION_REMINDER',
  'UNCLAIMED_EXTENSION_REVIEW',
  // Phase 5 production inbox notices (queueProductionNotice): customer, assigned jeweler.
  'ORDER_IN_PRODUCTION',
  'WORK_ORDER_ASSIGNED',
  'QC_REWORK_REQUIRED',
  'PRODUCTION_INCIDENT_RESOLVED',
] as const;
export type PickupEmailEventType = (typeof PICKUP_EMAIL_TYPES)[number];

export interface PickupEmailEvent {
  readonly id: string;
  readonly orderId: string;
  readonly eventType: PickupEmailEventType;
  readonly claimId?: string;
  readonly appointmentId?: string;
  readonly timeWindow?: string;
  readonly deliveryId?: string;
  readonly dedupeKey?: string;
  readonly tripId?: string;
  readonly stopId?: string;
  readonly recoveryId?: string;
  readonly finalConfirmationId?: string;
  readonly createdAt?: Date;
  readonly delayMinutes?: number;
  readonly shipperUserId?: string;
  readonly tripDate?: string;
  readonly noticeAttempt?: number;
  /** DELIVERY_REBOOK_EMAIL: STORE_UNSCHEDULED when the Store removed the booking (B5). */
  readonly notice?: string;
  /** DELIVERY_REBOOK_EMAIL of a Store unschedule: the removed booking date. */
  readonly deliveryDate?: string;
  /** DELIVERY_UNBOOKED_ESCALATION: whole days without a valid booking when flagged (B11). */
  readonly waitingDays?: number;
  /** DELIVERY_UNBOOKED_SUMMARY: orders flagged by the first-run backfill (B11). */
  readonly orderCount?: number;
  /** WORK_ORDER_ASSIGNED / QC_REWORK_REQUIRED / PRODUCTION_INCIDENT_RESOLVED: recipient and Work Order. */
  readonly jewelerUserId?: string;
  readonly workOrderId?: string;
  readonly workOrderNo?: string;
}

export interface PickupNotificationRepository {
  claimDue(
    now: Date,
    retryAt: Date,
    emailConfigured?: boolean,
  ): Promise<PickupEmailEvent[]>;
  isHandoverRecoveryStartPending(recoveryId: string): Promise<boolean>;
  defer(event: PickupEmailEvent, dueAt: Date): Promise<void>;
  finish(event: PickupEmailEvent, now: Date): Promise<void>;
  hasUnclaimedRing(claimId: string, orderId: string): Promise<boolean>;
  hasHandover(orderId: string): Promise<boolean>;
  getCurrentDeliveryDate(
    orderId: string,
    appointmentId: string,
  ): Promise<string | undefined>;
  isTripPublished(tripId: string): Promise<boolean>;
  getEtaRoute(event: PickupEmailEvent): Promise<DeliveryEtaRoute | undefined>;
  saveEta(
    event: PickupEmailEvent,
    stops: readonly DeliveryEtaStop[],
    now: Date,
  ): Promise<void>;
  getCurrentEta(event: PickupEmailEvent): Promise<Date | undefined>;
  isDeliveryWindowCurrent(event: PickupEmailEvent): Promise<boolean>;
  markDeliveryWindowSent(event: PickupEmailEvent, sentAt: Date): Promise<void>;
  markDeliveryWindowFailed(event: PickupEmailEvent, now: Date): Promise<void>;
  /** The current booking's hold: cutoffAt is payment_deadline_at (B2 hold deadline). */
  getDeliveryCutoff(
    orderId: string,
    appointmentId: string,
  ): Promise<
    | {
        date: string;
        cutoffAt: Date;
        deliveryId?: string;
        /** Start of the unpaid hold cycle (absent for a booking made before B2). */
        holdStartedAt?: Date;
      }
    | undefined
  >;
  settleDeliveryCutoff(
    event: PickupEmailEvent,
    now: Date,
    paidInTime: boolean,
  ): Promise<void>;
  markRedeliveryInvitationSent(
    event: PickupEmailEvent,
    sentAt: Date,
  ): Promise<void>;
  markInvitationSent(
    event: PickupEmailEvent,
    notificationId: string,
    sentAt: Date,
    schedulePickupReminders?: boolean,
    deliveryContactAt?: Date,
  ): Promise<void>;
  openReview(event: PickupEmailEvent, now: Date): Promise<void>;
  /** True while the Manager's EXTEND decision that scheduled this event is still the latest. */
  /** The EXTEND decision this event belongs to while it is still the latest one; otherwise undefined. */
  findCurrentUnclaimedExtension(
    event: PickupEmailEvent,
  ): Promise<{ readonly extendedUntil?: Date } | undefined>;
}

export interface DeliveryEtaStop {
  readonly stopId: string;
  readonly deliveryId: string;
  readonly orderId: string;
  readonly appointmentId: string;
  readonly point: DeliveryPoint;
  readonly windowStart?: Date;
  readonly windowEnd?: Date;
  readonly estimatedArrivalAt?: Date;
}

export interface DeliveryEtaRoute {
  readonly origin?: DeliveryPoint;
  readonly stops: readonly DeliveryEtaStop[];
}
