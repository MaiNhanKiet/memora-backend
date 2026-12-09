import type { PickupAppointment } from '@app/contracts';

export const PICKUP_APPOINTMENTS = Symbol('PICKUP_APPOINTMENTS');

export interface SetPickupDate {
  readonly orderId: string;
  readonly date: string;
  readonly expectedId: string | null;
  readonly customerIdentityId?: string;
  readonly staffUserId?: string;
  readonly reason?: string;
  readonly today: string;
}

export interface PickupFollowUpRecord {
  readonly orderId: string;
  readonly appointment?: PickupAppointment & { createdAt: Date };
  readonly readyEmailSentAt?: string;
  readonly managerReviewAt?: Date;
  /** Deadline of the latest EXTEND decision while it is the Manager's latest decision. */
  readonly extendedUntil?: Date;
}

export interface PickupAppointmentRepository {
  getActive(orderId: string): Promise<PickupAppointment | undefined>;
  getFollowUps(orderIds: string[]): Promise<PickupFollowUpRecord[]>;
  schedule(input: SetPickupDate): Promise<PickupAppointment>;
}
