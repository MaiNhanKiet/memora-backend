import { HttpStatus } from '@nestjs/common';
import { CLAIM_REASONS, IAM_ERROR, ORDER_REASONS } from '@app/contracts';
import { answerRefusals, type RefusalTexts } from '../../../shared/refusal';

const {
  BAD_REQUEST,
  CONFLICT,
  FORBIDDEN,
  NOT_FOUND,
  PRECONDITION_FAILED,
  TOO_MANY_REQUESTS,
} = HttpStatus;

const TEXTS: RefusalTexts = {
  // Comes with details.
  [CLAIM_REASONS.DATA_INVALID]: {
    status: BAD_REQUEST,
    message: 'Dữ liệu chưa hợp lệ.',
  },
  [CLAIM_REASONS.CUSTOMER_ONLY]: {
    status: FORBIDDEN,
    message: 'Chỉ khách hàng dùng được chức năng này.',
  },
  [CLAIM_REASONS.NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy yêu cầu hậu mãi này.',
  },
  [CLAIM_REASONS.RING_NOT_FOUND]: {
    status: NOT_FOUND,
    message: 'Không tìm thấy nhẫn này.',
  },
  [CLAIM_REASONS.RING_NOT_DELIVERED]: {
    status: CONFLICT,
    message: 'Nhẫn này chưa được giao cho khách nên chưa có hậu mãi.',
  },
  [CLAIM_REASONS.RING_REFUNDED]: {
    status: CONFLICT,
    message: 'Nhẫn này đã trả lại và hoàn tiền nên không còn hậu mãi.',
  },
  [CLAIM_REASONS.SERIAL_REPLACED]: {
    status: CONFLICT,
    message: 'Số seri này đã được thay bằng số khác khi đổi nhẫn.',
  },
  [CLAIM_REASONS.ALREADY_OPEN]: {
    status: CONFLICT,
    message: 'Nhẫn này đang có một yêu cầu hậu mãi chưa xong.',
  },
  [CLAIM_REASONS.RELATION_REQUIRED]: {
    status: PRECONDITION_FAILED,
    message:
      'Người này không phải người mua. Ghi rõ quan hệ với người mua, rồi gửi mã email mới.',
  },
  [CLAIM_REASONS.STATE_CHANGED]: {
    status: CONFLICT,
    message: 'Yêu cầu vừa chuyển sang bước khác. Mời bạn tải lại.',
  },
  [CLAIM_REASONS.NEEDS_MANAGER]: {
    status: FORBIDDEN,
    message: 'Bước này do Quản lý quyết định.',
  },
  [CLAIM_REASONS.OWNER_DECIDES]: {
    status: FORBIDDEN,
    message:
      'Chỉ người mua nhẫn mới đồng ý được việc trả nhẫn và hoàn tiền. Mời người mua trả lời.',
  },
  [CLAIM_REASONS.RING_WRITTEN_OFF]: {
    status: CONFLICT,
    message:
      'Nhẫn cũ đã hủy để làm lại nên không sửa hay trả lại được. Chỉ có thể làm lại nhẫn hoặc hoàn tiền.',
  },
  [CLAIM_REASONS.RETURN_NOT_POSSIBLE]: {
    status: CONFLICT,
    message:
      'Yêu cầu gửi sau thời hạn trả nhẫn. Chỉ hoàn tiền được khi nhẫn còn bảo hành và không sửa được, hoặc khi cửa hàng làm mất, làm hỏng nhẫn.',
  },
  [CLAIM_REASONS.EXCHANGE_NOT_POSSIBLE]: {
    status: CONFLICT,
    message:
      'Nhẫn đã hết bảo hành lúc gửi yêu cầu nên không làm lại nhẫn mới miễn phí được. Mời chọn sửa có tính phí, hoặc đánh dấu lỗi của cửa hàng nếu cửa hàng làm mất, làm hỏng nhẫn.',
  },
  // Comes with details.
  [ORDER_REASONS.REFUND_TOO_MUCH]: {
    status: CONFLICT,
    message: 'Số tiền hoàn lớn hơn số còn có thể hoàn cho nhẫn này.',
  },
  [ORDER_REASONS.REFUND_OPEN]: {
    status: CONFLICT,
    message:
      'Đơn này đang có một khoản hoàn tiền chưa xong. Xử lý khoản đó trước.',
  },
  [ORDER_REASONS.REFUND_SOURCE_INVALID]: {
    status: CONFLICT,
    message: 'Không hoàn được vào khoản thanh toán này.',
  },
  [CLAIM_REASONS.RING_NOT_IN_STORE]: {
    status: CONFLICT,
    message: 'Cửa hàng chưa nhận nhẫn. Nhận nhẫn trước rồi làm bước này.',
  },
  [CLAIM_REASONS.TOO_MANY_PICTURES]: {
    status: CONFLICT,
    message: 'Yêu cầu đã có đủ 10 ảnh.',
  },
  [CLAIM_REASONS.SERVICE_NOT_POSSIBLE]: {
    status: CONFLICT,
    message: 'Có dịch vụ không dùng được cho nhẫn này.',
  },
  [CLAIM_REASONS.MATERIAL_PRICE_MISSING]: {
    status: CONFLICT,
    message: 'Vật liệu chưa có giá.',
  },
  [CLAIM_REASONS.PRICE_CHANGED]: {
    status: CONFLICT,
    message: 'Giá vừa thay đổi. Mời bạn xem lại số tiền mới.',
  },
  // Comes with details.
  [CLAIM_REASONS.PARTS_NOT_DECIDED]: {
    status: PRECONDITION_FAILED,
    message: 'Chọn trả kho hoặc hủy cho từng vật liệu thợ đang giữ.',
  },
  [CLAIM_REASONS.FEE_NOT_OPEN]: {
    status: CONFLICT,
    message: 'Yêu cầu này không còn khoản phí nào cần thanh toán.',
  },
  [CLAIM_REASONS.FEE_NOT_PAID]: {
    status: CONFLICT,
    message: 'Cần thanh toán phí dịch vụ trước khi nhận nhẫn.',
  },
  [CLAIM_REASONS.NO_PICKUP_CODE]: {
    status: CONFLICT,
    message: 'Yêu cầu này hiện không có mã nhận nhẫn.',
  },
  [CLAIM_REASONS.PICKUP_CODE_REQUIRED]: {
    status: PRECONDITION_FAILED,
    message: 'Cần quét mã nhận nhẫn của khách.',
  },
  [CLAIM_REASONS.PICKUP_CODE_INVALID]: {
    status: NOT_FOUND,
    message:
      'Mã nhận nhẫn không đúng, đã dùng hoặc đã hết hạn. Mời khách mở lại trang yêu cầu.',
  },
  [CLAIM_REASONS.PICKUP_CODE_LOCKED]: {
    status: TOO_MANY_REQUESTS,
    message: 'Bạn đã nhập sai quá nhiều lần. Mời bạn thử lại sau 15 phút.',
  },
  // From IAM, for the person at the counter.
  [IAM_ERROR.EMAIL_CODE_INVALID]: {
    status: BAD_REQUEST,
    message: 'Mã không đúng hoặc đã hết hạn.',
  },
  [IAM_ERROR.GUEST_PROFILE_LOCKED]: {
    status: FORBIDDEN,
    message: 'Hồ sơ của khách đang bị khóa. Mời bạn báo Quản trị viên.',
  },
  [IAM_ERROR.GUEST_PROFILE_CHANGED]: {
    status: CONFLICT,
    message: 'Hồ sơ của khách vừa thay đổi. Mời bạn gửi mã mới và thử lại.',
  },
};

/** For everything that ends in a `Refusal` with a code of CLAIM_REASONS. */
export function answerClaim<T>(work: () => Promise<T>): Promise<T> {
  return answerRefusals(TEXTS, work);
}
