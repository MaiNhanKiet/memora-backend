import { HttpStatus } from '@nestjs/common';
import { DELIVERY_REASONS, ORDER_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const TEXTS: RefusalTexts = {
  [ORDER_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy đơn hàng này.',
  },
  [DELIVERY_REASONS.NOT_OPEN]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ chọn ngày giao khi nhẫn đã làm xong và đơn giao tận nhà.',
  },
  [DELIVERY_REASONS.DAY_NOT_BOOKABLE]: {
    status: HttpStatus.CONFLICT,
    message: 'Không đặt giao được vào ngày này. Mời bạn chọn ngày khác.',
  },
  [DELIVERY_REASONS.DAY_FULL]: {
    status: HttpStatus.CONFLICT,
    message: 'Buổi này đã kín lịch giao. Mời bạn chọn ngày hoặc buổi khác.',
  },
  [DELIVERY_REASONS.DATE_LOCKED]: {
    status: HttpStatus.CONFLICT,
    message: 'Lịch giao đã chốt, không đổi được nữa.',
  },
  [DELIVERY_REASONS.PARCEL_NOT_BACK]: {
    status: HttpStatus.CONFLICT,
    message:
      'Lần giao trước chưa thành công và nhẫn chưa về đến cửa hàng. Mời bạn chọn lại ngày sau.',
  },
  [DELIVERY_REASONS.STORE_ONLY]: {
    status: HttpStatus.CONFLICT,
    message:
      'Đơn đã giao không thành công quá số lần cho phép. Mời bạn đến cửa hàng nhận nhẫn.',
  },
  [DELIVERY_REASONS.PROPOSAL_OPEN]: {
    status: HttpStatus.CONFLICT,
    message:
      'Cửa hàng đã đề xuất một lịch giao. Mời bạn trả lời đề xuất đó trước.',
  },
  [DELIVERY_REASONS.TRY_AGAIN]: {
    status: HttpStatus.CONFLICT,
    message: 'Lịch giao vừa thay đổi. Mời bạn thử lại sau ít phút.',
  },
};

/** For everything that ends in a `Refusal` with a code of DELIVERY_REASONS. */
export function answerBooking<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
