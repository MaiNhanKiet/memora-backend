import type {
  DeliveryFailure,
  FaultParty,
  NOT_DELIVERED_REASONS,
  NotDeliveredReason,
} from '@app/contracts';

/** `text` is what the customer reads. Without a fault the Manager says whose it is (FUL-09). */
export interface FailureReason {
  readonly text: string;
  readonly faultParty?: FaultParty;
}

type Reasons = typeof NOT_DELIVERED_REASONS;

const OTHER: FailureReason = { text: 'Lý do khác' };

const REASONS: {
  readonly [Result in DeliveryFailure]: Readonly<
    Record<Reasons[Result][number], FailureReason>
  >;
} = {
  FAILED: {
    CUSTOMER_ABSENT: {
      text: 'Không gặp được người nhận',
      faultParty: 'CUSTOMER',
    },
    CUSTOMER_UNREACHABLE: {
      text: 'Không liên lạc được với người nhận',
      faultParty: 'CUSTOMER',
    },
    CUSTOMER_ASKED_LATER: {
      text: 'Người nhận hẹn giao hôm khác',
      faultParty: 'CUSTOMER',
    },
    NO_CODE: { text: 'Người nhận không đưa được mã nhận hàng' },
    WRONG_ADDRESS: { text: 'Địa chỉ giao không đúng' },
    PARCEL_PROBLEM: {
      text: 'Kiện hàng bị hư hỏng hoặc thất lạc',
      faultParty: 'MEMORA',
    },
    NOT_ENOUGH_TIME: {
      text: 'MEMORA không kịp giao trong buổi',
      faultParty: 'MEMORA',
    },
    OTHER,
  },
  REJECTED: {
    NOT_AS_ORDERED: { text: 'Nhẫn không đúng với đơn đã đặt' },
    DAMAGED: { text: 'Nhẫn bị hư hỏng', faultParty: 'MEMORA' },
    WRONG_SIZE: { text: 'Nhẫn không vừa' },
    CHANGED_MIND: {
      text: 'Người nhận đổi ý, không nhận nhẫn',
      faultParty: 'CUSTOMER',
    },
    OTHER,
  },
};

/** Nothing for a reason of the other result. */
export function failureReason(
  result: DeliveryFailure,
  reason: NotDeliveredReason,
): FailureReason | undefined {
  const reasons: Partial<Record<NotDeliveredReason, FailureReason>> =
    REASONS[result];
  return Object.hasOwn(reasons, reason) ? reasons[reason] : undefined;
}
