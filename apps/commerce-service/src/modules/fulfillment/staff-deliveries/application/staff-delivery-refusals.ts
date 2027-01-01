import { HttpStatus } from '@nestjs/common';
import { SHIPPER_TRIP_REASONS, STAFF_DELIVERY_REASONS } from '@app/contracts';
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
  [SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ cấp mã mới khi đơn đang trên đường giao.',
  },
  [STAFF_DELIVERY_REASONS.NOT_FAILED]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ nhận lại nhẫn của lần giao chưa thành công.',
  },
  [STAFF_DELIVERY_REASONS.NEEDS_MANAGER]: {
    status: HttpStatus.CONFLICT,
    message: 'Kiện này do Quản lý nhận. Bạn giữ kiện lại và báo Quản lý.',
  },
  [STAFF_DELIVERY_REASONS.ALREADY_BACK]: {
    status: HttpStatus.CONFLICT,
    message:
      'Kiện của lần giao này đã được ghi nhận trước đó với thông tin khác.',
  },
};

/** For everything that ends in a `Refusal` with a code of STAFF_DELIVERY_REASONS. */
export function answerStaffDelivery<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
