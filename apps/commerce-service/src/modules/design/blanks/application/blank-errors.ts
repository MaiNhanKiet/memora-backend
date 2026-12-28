import {
  ConflictException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ReasonedException } from '@app/common';
import {
  BLANK_FAILURES,
  BLANK_REASONS,
  DESIGN_REASONS,
  type BlankFailureCode,
} from '@app/contracts';
import type { BlankRefusal } from '../domain/blank-refusal';
import type { AiBlanks } from './ai-blanks.port';

const { PRECONDITION_FAILED, CONFLICT, BAD_REQUEST } = HttpStatus;

const REFUSALS = {
  [BLANK_REASONS.DATA_INVALID]: [
    BAD_REQUEST,
    'Lựa chọn không hợp lệ, bạn hãy chọn lại hoặc tự mô tả',
  ],
  [BLANK_REASONS.NOT_FOR_DESIGN]: [
    PRECONDITION_FAILED,
    'Chỉ thiết kế riêng chưa chọn phôi có sẵn mới tạo được phôi bằng AI',
  ],
  [BLANK_REASONS.SHAPE_REFUSED]: [
    PRECONDITION_FAILED,
    'AI không thể xử lý mô tả này, bạn hãy mô tả lại hình dáng nhẫn',
  ],
  [BLANK_REASONS.TALK_BUSY]: [
    CONFLICT,
    'Tin nhắn chưa được gửi vì có tin nhắn khác đang xử lý, bạn hãy gửi lại',
  ],
  [BLANK_REASONS.NOT_READY]: [
    PRECONDITION_FAILED,
    'Bạn hãy mô tả đủ hình dáng nhẫn trước khi tạo phôi',
  ],
  [BLANK_REASONS.REFERENCE_NOT_USABLE]: [
    PRECONDITION_FAILED,
    'Ảnh tham khảo phải là ảnh JPG hoặc PNG bạn đã tải lên',
  ],
  [BLANK_REASONS.DESIGN_LIMIT_REACHED]: [
    CONFLICT,
    'Thiết kế này đã hết lượt tạo phôi bằng AI',
  ],
  [BLANK_REASONS.DAILY_LIMIT_REACHED]: [
    CONFLICT,
    'Bạn đã hết lượt tạo phôi bằng AI hôm nay',
  ],
} as const;

const FAILURES: Readonly<Record<BlankFailureCode, string>> = {
  [BLANK_FAILURES.PROVIDER_FAILED]:
    'AI chưa tạo được phôi này, lượt tạo đã được hoàn lại',
  [BLANK_FAILURES.FILE_INVALID]:
    'File 3D AI trả về không dùng được, lượt tạo đã được hoàn lại',
  [BLANK_FAILURES.TIMED_OUT]:
    'Tạo phôi mất quá nhiều thời gian, lượt tạo đã được hoàn lại',
  [BLANK_FAILURES.INTERRUPTED]:
    'Việc tạo phôi bị gián đoạn, lượt tạo đã được hoàn lại',
  [BLANK_FAILURES.REFERENCE_NOT_USABLE]:
    'Không đọc được ảnh tham khảo, lượt tạo đã được hoàn lại',
  [BLANK_FAILURES.DESIGN_DELETED]: 'Thiết kế đã bị xóa khi đang tạo phôi',
  [BLANK_FAILURES.DESIGN_CHANGED]:
    'Thiết kế đã chọn phôi có sẵn hoặc đã đặt hàng khi đang tạo phôi',
};

export function failureMessage(code: BlankFailureCode): string {
  return FAILURES[code];
}

export function refused(code: keyof typeof REFUSALS): ReasonedException {
  const [status, message] = REFUSALS[code];
  return new ReasonedException(status, code, [{ code, message }]);
}

export function designRefused(refusal: BlankRefusal | 'MISSING'): Error {
  switch (refusal) {
    case 'MISSING':
      return new NotFoundException(DESIGN_REASONS.NOT_FOUND);
    case 'ORDERED':
      return new ConflictException(DESIGN_REASONS.ORDERED);
    case 'NOT_FOR_DESIGN':
      return refused(BLANK_REASONS.NOT_FOR_DESIGN);
  }
}

export function outage(
  code: typeof BLANK_REASONS.UNAVAILABLE | typeof BLANK_REASONS.TRY_AGAIN,
): RpcException {
  return new RpcException({ code: GrpcStatus.UNAVAILABLE, message: code });
}

export function requireAi(ai: AiBlanks | undefined): AiBlanks {
  if (!ai) throw outage(BLANK_REASONS.UNAVAILABLE);
  return ai;
}
