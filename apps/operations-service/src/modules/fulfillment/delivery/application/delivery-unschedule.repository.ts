import type { UnscheduleDeliveryResponse } from '@app/contracts';

export const DELIVERY_UNSCHEDULE = Symbol('DELIVERY_UNSCHEDULE');

export interface UnscheduleDeliveryCommand {
  readonly orderId: string;
  readonly requestId: string;
  readonly reason: string;
  readonly actorId: string;
  /** 05: the booking the Manager saw; a different current one is 409 APPOINTMENT_CHANGED:<id>. */
  readonly expectedAppointmentId?: string;
}

export interface DeliveryUnscheduleRepository {
  /**
   * B5: in one transaction, cancels the order's valid home-delivery booking (CANCELLED_BY_STORE),
   * with or without a delivery attempt yet (an unpaid hold included). An existing attempt leaves its
   * DRAFT trip and waits for a new date. Revokes the handover QR, records the reason and the
   * Manager, queues the invitation to choose a new date and pauses the 30-day clock. Throws 409
   * DELIVERY_UNSCHEDULE_ERRORS.
   */
  unschedule(
    command: UnscheduleDeliveryCommand,
  ): Promise<UnscheduleDeliveryResponse>;
}
