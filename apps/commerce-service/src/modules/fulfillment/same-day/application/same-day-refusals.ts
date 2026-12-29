import { HttpStatus } from '@nestjs/common';
import { DELIVERY_REASONS, DELIVERY_REQUEST_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const { CONFLICT, NOT_FOUND } = HttpStatus;

const TEXTS: RefusalTexts = {
  [DELIVERY_REQUEST_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy yêu cầu này.',
  },
  [DELIVERY_REQUEST_REASONS.DECISION_EARLY]: {
    status: CONFLICT,
    message: 'Khách vẫn còn gửi được yêu cầu giao trong ngày, chưa duyệt được.',
  },
  [DELIVERY_REQUEST_REASONS.DECISION_LATE]: {
    status: CONFLICT,
    message: 'Đã quá giờ duyệt yêu cầu giao trong ngày.',
  },
  [DELIVERY_REQUEST_REASONS.CHANGED]: {
    status: CONFLICT,
    message: 'Danh sách yêu cầu giao trong ngày vừa thay đổi. Mời bạn tải lại.',
  },
  // Comes with details.
  [DELIVERY_REQUEST_REASONS.NOT_FITTING]: {
    status: CONFLICT,
    message: 'Có yêu cầu không xếp được vào chiều nay.',
  },
  [DELIVERY_REASONS.TRY_AGAIN]: {
    status: CONFLICT,
    message: 'Lịch giao vừa thay đổi. Mời bạn thử lại.',
  },
};

/** For everything that ends in a `Refusal` while the requests of today are decided. */
export function answerSameDay<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
