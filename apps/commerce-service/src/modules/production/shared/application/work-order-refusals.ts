import { HttpStatus } from '@nestjs/common';
import { WORK_ORDER_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const TEXTS: RefusalTexts = {
  [WORK_ORDER_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy lệnh sản xuất này.',
  },
  [WORK_ORDER_REASONS.RING_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy nhẫn này.',
  },
  [WORK_ORDER_REASONS.RING_NOT_READY]: {
    status: HttpStatus.PRECONDITION_FAILED,
    message: 'Nhẫn chưa đủ điều kiện để giao thợ.',
  },
  [WORK_ORDER_REASONS.ALREADY_OPEN]: {
    status: HttpStatus.CONFLICT,
    message: 'Nhẫn này đã được giao cho một thợ.',
  },
  [WORK_ORDER_REASONS.RING_NOT_WAITING]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ giao thợ khi đơn đang xử lý và nhẫn chưa làm.',
  },
  [WORK_ORDER_REASONS.JEWELER_NOT_AVAILABLE]: {
    status: HttpStatus.CONFLICT,
    message: 'Người này không phải là thợ đang làm việc.',
  },
  [WORK_ORDER_REASONS.STATE_CHANGED]: {
    status: HttpStatus.CONFLICT,
    message: 'Lệnh sản xuất đã ở trạng thái khác. Mời bạn tải lại.',
  },
  [WORK_ORDER_REASONS.ISSUE_OPEN]: {
    status: HttpStatus.CONFLICT,
    message: 'Lệnh đang có sự cố, chờ Quản lý xử lý xong.',
  },
  [WORK_ORDER_REASONS.NO_ISSUE]: {
    status: HttpStatus.CONFLICT,
    message: 'Lệnh này không có sự cố nào đang mở.',
  },
  [WORK_ORDER_REASONS.PARTS_MISSING]: {
    status: HttpStatus.PRECONDITION_FAILED,
    message: 'Nhẫn còn thiếu vật tư.',
  },
  [WORK_ORDER_REASONS.DELAY_REASON_REQUIRED]: {
    status: HttpStatus.PRECONDITION_FAILED,
    message: 'Ngày mới muộn hơn ngày đã báo khách, cần lý do.',
  },
  [WORK_ORDER_REASONS.OWN_WORK]: {
    status: HttpStatus.FORBIDDEN,
    message: 'Không ai được tự kiểm tra nhẫn mình làm.',
  },
};

/** For everything that ends in a `Refusal` with a code of WORK_ORDER_REASONS. */
export function answerWork<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
