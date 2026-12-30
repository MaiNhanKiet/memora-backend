import { HttpStatus } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ReasonedException } from '@app/common';
import { MEMORY_REASONS } from '@app/contracts';

type MemoryReason = (typeof MEMORY_REASONS)[keyof typeof MEMORY_REASONS];

const REFUSALS = {
  [MEMORY_REASONS.CUSTOMER_ONLY]: {
    status: HttpStatus.FORBIDDEN,
    message: 'Chỉ khách mua nhẫn đã đăng nhập mới mở được kỷ niệm.',
  },
  [MEMORY_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy kỷ niệm này.',
  },
  [MEMORY_REASONS.CHANGED]: {
    status: HttpStatus.CONFLICT,
    message:
      'Kỷ niệm vừa được sửa ở nơi khác. Vui lòng tải lại trang rồi sửa tiếp.',
  },
  [MEMORY_REASONS.TEMPLATE_REQUIRED]: {
    status: HttpStatus.CONFLICT,
    message: 'Hãy chọn mẫu trước khi điền nội dung.',
  },
  [MEMORY_REASONS.NOT_ACTIVE]: {
    status: HttpStatus.CONFLICT,
    message: 'Bạn chia sẻ được sau khi nhận nhẫn.',
  },
  [MEMORY_REASONS.DISABLED]: {
    status: HttpStatus.CONFLICT,
    message: 'Kỷ niệm này đã tắt, chỉ còn xem và xóa nội dung được.',
  },
  [MEMORY_REASONS.NO_SIGNATURE]: {
    status: HttpStatus.CONFLICT,
    message: 'Nhẫn này chưa có hình sóng âm hoặc vân tay để hiện trên kỷ niệm.',
  },
  [MEMORY_REASONS.PIN_INVALID]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Mã PIN gồm 4 đến 6 chữ số.',
  },
  [MEMORY_REASONS.NOT_SHARED]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Kỷ niệm này hiện không được chia sẻ.',
  },
  [MEMORY_REASONS.UNLOCK_REQUIRED]: {
    status: HttpStatus.FORBIDDEN,
    message: 'Hãy nhập mã PIN để xem.',
  },
  [MEMORY_REASONS.SCAN_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Lượt quét đã hết hạn. Vui lòng quét lại nhẫn.',
  },
  [MEMORY_REASONS.TEMPLATE_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy mẫu này.',
  },
  [MEMORY_REASONS.TEMPLATE_NOT_ACTIVE]: {
    status: HttpStatus.CONFLICT,
    message: 'Mẫu này không còn chọn được. Vui lòng chọn mẫu khác.',
  },
  [MEMORY_REASONS.TEMPLATE_CODE_EXISTS]: {
    status: HttpStatus.CONFLICT,
    message: 'Mã mẫu này đã có.',
  },
  [MEMORY_REASONS.TEMPLATE_STALE]: {
    status: HttpStatus.CONFLICT,
    message: 'Mẫu vừa được sửa ở nơi khác. Vui lòng tải lại trang.',
  },
} as const satisfies Partial<
  Record<
    MemoryReason,
    { readonly status: HttpStatus; readonly message: string }
  >
>;

export function memoryRefusal(code: keyof typeof REFUSALS): ReasonedException {
  const { status, message } = REFUSALS[code];
  return new ReasonedException(status, code, [{ code, message }]);
}

/** 503. An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
export function memoryOutage(reason: string): RpcException {
  return new RpcException({ code: GrpcStatus.UNAVAILABLE, message: reason });
}
