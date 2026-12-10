import type {
  DeliveryAppointment,
  DeliveryChangeAddress,
  DeliveryFollowUp,
  DeliveryFollowUpOutcome,
  DeliveryWindowAnswer,
  DeliveryWindowResponse,
  OrderDeliveryAddress,
} from '@app/contracts';
import type { DeliveryPoint } from './delivery-feasibility.port';

export const DELIVERY_APPOINTMENTS = Symbol('DELIVERY_APPOINTMENTS');

export interface ScheduleDeliveryAppointment {
  readonly orderId: string;
  readonly customerIdentityId: string;
  readonly date: string;
  /** Booking cutoff of `date` (cutoff time D-1): the booking and a change must happen before it. */
  readonly bookingCutoff: Date;
  /** HH:mm of the booking cutoff, to compute the cutoff of the booking being replaced. */
  readonly cutoffTime: string;
  /** Central configuration in force at booking (read before the transaction, plan A4). */
  readonly holdHours: number;
  /** 0 = no hold reminder. */
  readonly holdReminderHours: number;
  readonly capacityRatio: number;
  readonly expectedAppointmentId?: string;
  /** An open redelivery id or "none"; checked under the order lock. */
  readonly expectedRedeliveryId?: string;
  readonly requestId: string;
  readonly address: OrderDeliveryAddress;
  readonly recipientName: string;
  readonly recipientPhone: string;
  readonly point: DeliveryPoint;
  readonly redeliveryId?: string;
  readonly deliveryApprovalId?: string;
}

export interface DeliveryAppointmentRepository {
  orderSchedule(orderId: string): Promise<{
    readonly readyEmailSentAt?: Date;
    readonly appointment?: DeliveryAppointment;
    readonly redelivery?: {
      id: string;
      /** CUSTOMER_REDELIVERY is a paid attempt 2; OPERATIONAL keeps the first attempt and has no fee. */
      rebookReason: 'OPERATIONAL' | 'CUSTOMER_REDELIVERY';
      amountDue?: number;
      /** Address and pin saved on the redelivery attempt, when it carries a valid pin. */
      address?: DeliveryChangeAddress;
    };
  }>;
  /** Days from `from` to `to` (both included) with free DRAFT trip capacity; never a Sunday or one of `holidays`. */
  candidateDays(
    from: string,
    to: string,
    holidays: readonly string[],
    capacityRatio: number,
  ): Promise<string[]>;
  schedule(input: ScheduleDeliveryAppointment): Promise<DeliveryAppointment>;
  listFollowUps(now: Date, orderIds?: string[]): Promise<DeliveryFollowUp[]>;
  recordFollowUp(input: DeliveryFollowUpAction): Promise<DeliveryFollowUp>;
  /**
   * 04: records the answer to the current D-1 notice (409 WINDOW_NOTICE_CHANGED:<id|NONE> for
   * another one). 04b: NOT_AVAILABLE removes the booking from its DRAFT trip, and the last allowed
   * decline switches the order to Store pickup.
   */
  recordWindowResponse(
    input: DeliveryWindowResponseAction,
  ): Promise<DeliveryWindowResponse>;
  /** 04b: NOT_AVAILABLE answers of the order that removed its booking. */
  countDeclines(orderId: string): Promise<number>;
}

export interface DeliveryWindowResponseAction {
  readonly orderId: string;
  readonly requestId: string;
  readonly customerIdentityId: string;
  /** Optional guard: the delivery appointment the customer saw. */
  readonly expectedAppointmentId?: string;
  /** The D-1 notice the customer answers (DeliveryAppointment.windowNoticeId). */
  readonly expectedNoticeId: string;
  readonly response: DeliveryWindowAnswer;
  readonly note?: string;
  readonly now: Date;
}

export interface DeliveryFollowUpAction {
  readonly orderId: string;
  readonly requestId: string;
  readonly staffUserId: string;
  readonly now: Date;
  readonly outcome: DeliveryFollowUpOutcome;
  readonly note?: string;
}
