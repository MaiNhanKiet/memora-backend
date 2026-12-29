import { HttpStatus } from '@nestjs/common';
import { SCHEDULE_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const TEXTS: RefusalTexts = {
  [SCHEDULE_REASONS.SHIPPER_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy nhân viên giao hàng này.',
  },
  [SCHEDULE_REASONS.BREAKS_BOOKINGS]: {
    status: HttpStatus.CONFLICT,
    message: 'Đổi lịch này thì không đủ người giao các đơn đã đặt.',
  },
  [SCHEDULE_REASONS.HAS_TRIP]: {
    status: HttpStatus.CONFLICT,
    message: 'Nhân viên này đã có chuyến giao trong buổi đó.',
  },
  [SCHEDULE_REASONS.TRY_AGAIN]: {
    status: HttpStatus.CONFLICT,
    message: 'Lịch giao vừa thay đổi. Mời bạn thử lại.',
  },
};

/** For everything that ends in a `Refusal` with a code of SCHEDULE_REASONS. */
export function answerSchedule<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
