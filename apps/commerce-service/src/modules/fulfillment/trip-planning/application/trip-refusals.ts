import { HttpStatus } from '@nestjs/common';
import { SCHEDULE_REASONS, TRIP_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const { CONFLICT, NOT_FOUND } = HttpStatus;

const TEXTS: RefusalTexts = {
  [TRIP_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy chuyến giao này.',
  },
  [SCHEDULE_REASONS.SHIPPER_NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy nhân viên giao hàng này.',
  },
  [TRIP_REASONS.DAY_OPEN]: {
    status: CONFLICT,
    message: 'Ngày này vẫn đang nhận đặt lịch giao, chưa xếp chuyến được.',
  },
  [TRIP_REASONS.SHIFT_LEFT]: {
    status: CONFLICT,
    message: 'Đã qua giờ xuất phát của buổi này.',
  },
  [TRIP_REASONS.NOT_DRAFT]: {
    status: CONFLICT,
    message: 'Chuyến này không còn là bản nháp.',
  },
  [TRIP_REASONS.EMPTY]: {
    status: CONFLICT,
    message: 'Chuyến này chưa có điểm giao nào.',
  },
  [TRIP_REASONS.NOT_CHANGEABLE]: {
    status: CONFLICT,
    message: 'Chuyến đã xuất phát hoặc đã hủy, không đổi được nữa.',
  },
  // The next three come with details.
  [TRIP_REASONS.STOP_NOT_POSSIBLE]: {
    status: CONFLICT,
    message: 'Có đơn không xếp vào chuyến này được.',
  },
  [TRIP_REASONS.TOO_LONG]: {
    status: CONFLICT,
    message: 'Chuyến này dài hơn thời gian của buổi giao.',
  },
  [TRIP_REASONS.ORDER_NOT_READY]: {
    status: CONFLICT,
    message: 'Có đơn trong chuyến chưa sẵn sàng giao.',
  },
  [TRIP_REASONS.TOO_EARLY]: {
    status: CONFLICT,
    message:
      'Chuyến chiều chỉ công bố được sau giờ chốt nhận đơn giao trong ngày.',
  },
  [TRIP_REASONS.SHIPPER_OFF]: {
    status: CONFLICT,
    message:
      'Nhân viên của chuyến không còn làm buổi này. Mời bạn đổi người giao.',
  },
  [TRIP_REASONS.SHIPPER_NOT_FREE]: {
    status: CONFLICT,
    message: 'Nhân viên này không làm buổi đó hoặc đã có chuyến khác.',
  },
  [TRIP_REASONS.NOT_STARTED]: {
    status: CONFLICT,
    message: 'Chỉ đóng được chuyến đã xuất phát.',
  },
  [TRIP_REASONS.PARCELS_OPEN]: {
    status: CONFLICT,
    message:
      'Còn đơn chưa giao xong hoặc nhẫn chưa về cửa hàng. Hãy nhận lại kiện trước, hoặc ghi thất lạc nếu không tìm thấy.',
  },
  [TRIP_REASONS.TRY_AGAIN]: {
    status: CONFLICT,
    message: 'Lịch giao vừa thay đổi. Mời bạn thử lại.',
  },
};

/** For everything that ends in a `Refusal` with a code of TRIP_REASONS. */
export function answerTrips<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
