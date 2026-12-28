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

export interface PickupDayRecord {
  readonly appointmentId: string;
  readonly orderId: string;
  readonly date: string;
  readonly status: string;
  /** NONE or the latest SALE_PICKUP handover session status. */
  readonly handoverStatus: string;
}

export interface PickupAppointmentRepository {
  getActive(orderId: string): Promise<PickupAppointment | undefined>;
  /** SCHEDULED and COMPLETED Store pickups of one day, oldest booking first. */
  listOnDate(
    date: string,
    skip: number,
    take: number,
  ): Promise<{ rows: PickupDayRecord[]; total: number }>;
  getFollowUps(orderIds: string[]): Promise<PickupFollowUpRecord[]>;
  schedule(input: SetPickupDate): Promise<PickupAppointment>;
}
