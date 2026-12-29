import { HttpStatus } from '@nestjs/common';
import { DELIVERY_REQUEST_REASONS, ORDER_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';
import { BOOKING_TEXTS } from '../../delivery-booking/application/booking-refusals';

const { CONFLICT, NOT_FOUND, PRECONDITION_FAILED } = HttpStatus;

const TEXTS: RefusalTexts = {
  ...BOOKING_TEXTS,
  // Comes with details.
  [ORDER_REASONS.DELIVERY_NOT_POSSIBLE]: {
    status: PRECONDITION_FAILED,
    message: 'Địa chỉ này không giao đến được.',
  },
  [DELIVERY_REQUEST_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy yêu cầu này.',
  },
  [DELIVERY_REQUEST_REASONS.OPEN]: {
    status: CONFLICT,
    message: 'Đơn đang có một yêu cầu giao hàng khác chưa được trả lời.',
  },
  [DELIVERY_REQUEST_REASONS.ANSWERED]: {
    status: CONFLICT,
    message: 'Yêu cầu này đã được trả lời hoặc đã đóng.',
  },
  [DELIVERY_REQUEST_REASONS.NOT_PROPOSED]: {
    status: CONFLICT,
    message: 'Cửa hàng chưa đề xuất lịch giao nào cho yêu cầu này.',
  },
  [DELIVERY_REQUEST_REASONS.NOT_SUPPORT]: {
    status: CONFLICT,
    message:
      'Yêu cầu giao trong ngày được duyệt chung một lần, không trả lời riêng.',
  },
  [DELIVERY_REQUEST_REASONS.HOLD_OPEN]: {
    status: CONFLICT,
    message: 'Khách đang giữ một ngày và chờ thanh toán, thử lại sau ít phút.',
  },
  [DELIVERY_REQUEST_REASONS.FEE_LOCKED]: {
    status: CONFLICT,
    message:
      'Đơn đã thanh toán hoặc đã đặt lịch giao nên địa chỉ và phí giao không đổi được nữa.',
  },
  [DELIVERY_REQUEST_REASONS.WAY_TOO_LONG]: {
    status: CONFLICT,
    message:
      'Đi và về địa chỉ này lâu hơn cả buổi giao. Mời bạn chọn buổi khác, hoặc trả lời khách là chưa giao được.',
  },
  [DELIVERY_REQUEST_REASONS.ADDRESS_IN_AREA]: {
    status: CONFLICT,
    message: 'Địa chỉ này đặt giao được ngay, hãy đổi cách nhận hàng.',
  },
  [DELIVERY_REQUEST_REASONS.ALREADY_PAID]: {
    status: CONFLICT,
    message: 'Đơn vừa được thanh toán nên địa chỉ và phí giao giữ nguyên.',
  },
  [DELIVERY_REQUEST_REASONS.SAME_DAY_CLOSED]: {
    status: CONFLICT,
    message: 'Hôm nay cửa hàng không còn nhận giao trong ngày.',
  },
  [DELIVERY_REQUEST_REASONS.SAME_DAY_NOT_BOOKED]: {
    status: CONFLICT,
    message:
      'Chỉ đơn đã thanh toán đủ và đã đặt lịch giao từ ngày mai mới xin giao trong hôm nay được.',
  },
};

/** For everything that ends in a `Refusal` with a code of DELIVERY_REQUEST_REASONS or DELIVERY_REASONS. */
export function answerRequest<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
