import type { BookingClockState } from '../../shared/booking-clock/booking-clock';

export const UNBOOKED_DELIVERIES = Symbol('UNBOOKED_DELIVERIES');

export interface UnbookedDeliveryCase {
  readonly orderId: string;
  readonly clock: BookingClockState;
  readonly escalatedAt: Date;
  readonly managerNote?: string;
  readonly managerNoteAt?: Date;
  readonly managerNoteByUserId?: string;
  /** The order's latest home-delivery booking, whatever its status. */
  readonly lastBooking?: {
    readonly appointmentId: string;
    readonly date: string;
    readonly status: string;
    readonly bookedAt: Date;
  };
}

export interface UnbookedDeliveryNote {
  readonly orderId: string;
  readonly requestId: string;
  readonly note: string;
  readonly actorId: string;
  readonly now: Date;
}

export interface UnbookedClockBackfill {
  /** Clocks created from the history of orders already waiting. */
  readonly created: number;
  /** Of those, the clocks already past 30 days (one summary email for all of them). */
  readonly flagged: number;
}

export interface UnbookedDeliveryRepository {
  /** Open flagged cases (escalated, not ended), oldest flag first. */
  listOverdue(
    page: number,
    limit: number,
  ): Promise<{ items: UnbookedDeliveryCase[]; total: number }>;
  /** 404 UNBOOKED_DELIVERY_CASE_NOT_FOUND without a flagged case; 409 for a reused requestId. */
  recordNote(input: UnbookedDeliveryNote): Promise<UnbookedDeliveryCase>;
  /**
   * B11 backfill, in one transaction: a clock for every home-delivery order already waiting
   * without one, computed from the real QC email time and its booking history. The clocks past
   * 30 days are flagged at once and get ONE summary email (one event for the run).
   */
  backfill(now: Date): Promise<UnbookedClockBackfill>;
  /** Flags every open clock that reached 30 days and queues one Manager email per order. */
  escalate(now: Date): Promise<number>;
}
