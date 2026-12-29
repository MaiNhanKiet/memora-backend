import type { HttpException } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  ORDER_REASONS,
  SHORTAGE_CURRENT_PRICE,
  SHORTAGE_REASONS,
} from '@app/contracts';
import { refusal } from '../../shared/application/order-errors';
import type { Refused } from './shortage.repository';

const { CLOSED, NOT_FOUND, NOT_ANSWERED } = SHORTAGE_REASONS;
const { CHOICE_NOT_POSSIBLE, SUBSTITUTE_NOT_AVAILABLE } = SHORTAGE_REASONS;

/** The customer reads these. */
const MESSAGES: Readonly<Record<string, string>> = {
  [NOT_FOUND]: 'Không tìm thấy phần đang thiếu này trong đơn của bạn.',
  [CLOSED]: 'Phần này của đơn vừa được xử lý. Mời bạn tải lại đơn hàng.',
  [NOT_ANSWERED]:
    'Cửa hàng đang tìm nguồn hàng và chưa có ngày dự kiến. Hiện bạn có thể chờ tin hoặc hủy đơn.',
  [CHOICE_NOT_POSSIBLE]:
    'Không dùng được cách này cho phần đang thiếu. Mời bạn chọn cách khác.',
  [SUBSTITUTE_NOT_AVAILABLE]:
    'Viên đá này vừa hết hoặc không dùng được cho nhẫn. Mời bạn tải lại đơn để chọn viên cùng màu khác nếu còn, hoặc chọn cách xử lý khác.',
  [ORDER_REASONS.REFUND_OPEN]:
    'Đơn đang có một khoản hoàn tiền chưa xong. Mời bạn liên hệ cửa hàng để hủy đơn.',
};

export function shortageRefusal({ refused, priceVnd }: Refused): HttpException {
  const plain = refusal(refused);
  const detail =
    priceVnd === undefined
      ? { code: refused, message: MESSAGES[refused] }
      : {
          code: SHORTAGE_CURRENT_PRICE,
          field: 'expectedPriceVnd',
          message: String(priceVnd),
        };
  return detail.message
    ? new ReasonedException(plain.getStatus(), refused, [detail])
    : plain;
}
