import { HttpStatus } from '@nestjs/common';
import { STAFF_DELIVERY_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const TEXTS: RefusalTexts = {
  [STAFF_DELIVERY_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy lần giao này.',
  },
  [STAFF_DELIVERY_REASONS.NOT_BOOKED]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ hủy được lịch giao đã chốt và chưa xuất phát.',
  },
};

/** For everything that ends in a `Refusal` with a code of STAFF_DELIVERY_REASONS. */
export function answerStaffDelivery<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
