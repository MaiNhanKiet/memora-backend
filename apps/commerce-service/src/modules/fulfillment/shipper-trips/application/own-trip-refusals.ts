import { HttpStatus } from '@nestjs/common';
import {
  SHIPPER_TRIP_REASONS,
  STAFF_DELIVERY_REASONS,
  TRIP_REASONS,
} from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const { CONFLICT, NOT_FOUND, PRECONDITION_FAILED } = HttpStatus;

const TEXTS: RefusalTexts = {
  [TRIP_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy chuyến giao này.',
  },
  [STAFF_DELIVERY_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy lần giao này.',
  },
  [SHIPPER_TRIP_REASONS.NOT_TODAY]: {
    status: CONFLICT,
    message: 'Chỉ bắt đầu được chuyến giao của hôm nay.',
  },
  [SHIPPER_TRIP_REASONS.STARTED]: {
    status: CONFLICT,
    message: 'Chuyến này đã xuất phát hoặc đã đóng.',
  },
  [SHIPPER_TRIP_REASONS.STILL_OPEN]: {
    status: CONFLICT,
    message:
      'Chuyến trước của bạn chưa đóng. Mời bạn bàn giao với quản lý trước khi đi chuyến mới.',
  },
  // This one and the wrong code come with details.
  [SHIPPER_TRIP_REASONS.PARCELS_DIFFER]: {
    status: CONFLICT,
    message: 'Các kiện đã nhận không khớp với chuyến giao.',
  },
  [TRIP_REASONS.ORDER_NOT_READY]: {
    status: CONFLICT,
    message: 'Có đơn trong chuyến chưa sẵn sàng giao.',
  },
  [SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY]: {
    status: CONFLICT,
    message: 'Đơn này không ở trên đường giao.',
  },
  [SHIPPER_TRIP_REASONS.CODE_WRONG]: {
    status: CONFLICT,
    message: 'Mã nhận hàng không đúng.',
  },
  [SHIPPER_TRIP_REASONS.CODE_LOCKED]: {
    status: CONFLICT,
    message:
      'Mã nhận hàng đã bị khóa vì nhập sai quá nhiều lần. Mời bạn liên hệ quản lý để cấp mã mới.',
  },
  [SHIPPER_TRIP_REASONS.CODE_MISSING]: {
    status: CONFLICT,
    message: 'Mời khách mở lại trang đơn hàng để lấy mã.',
  },
  [SHIPPER_TRIP_REASONS.EVIDENCE_NOT_USABLE]: {
    status: PRECONDITION_FAILED,
    message: 'Ảnh này không dùng được. Mời bạn chụp và tải lên lại.',
  },
};

export function answerOwnTrip<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
