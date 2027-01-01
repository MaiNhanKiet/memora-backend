import { HttpStatus, NotFoundException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ReasonedException } from '@app/common';
import {
  RETRY_AFTER_SECONDS,
  STORE_QUESTION_REASONS,
  type ConsultationErrorCode,
} from '@app/contracts';

/** Stable code is the gRPC status message; the Gateway maps it to HTTP. */
export function conversationNotFound(): NotFoundException {
  const code: ConsultationErrorCode = 'CONVERSATION_NOT_FOUND';
  return new NotFoundException(code);
}

export function consultationRateLimited(
  retryAfterSeconds: number,
): ReasonedException {
  const code: ConsultationErrorCode = 'CONSULTATION_RATE_LIMITED';
  return new ReasonedException(HttpStatus.TOO_MANY_REQUESTS, code, [
    { code: RETRY_AFTER_SECONDS, message: String(retryAfterSeconds) },
  ]);
}

export function consultationUnavailable(): RpcException {
  const code: ConsultationErrorCode = 'CONSULTATION_UNAVAILABLE';
  return new RpcException({ code: GrpcStatus.UNAVAILABLE, message: code });
}

export function consultationTimeout(): RpcException {
  const code: ConsultationErrorCode = 'CONSULTATION_TIMEOUT';
  return new RpcException({
    code: GrpcStatus.DEADLINE_EXCEEDED,
    message: code,
  });
}

export function storeQuestionNotFound(): ReasonedException {
  const code = STORE_QUESTION_REASONS.NOT_FOUND;
  return new ReasonedException(HttpStatus.NOT_FOUND, code, [
    { code, message: 'Không tìm thấy câu hỏi này.' },
  ]);
}

export function storeQuestionAnswered(): ReasonedException {
  const code = STORE_QUESTION_REASONS.ANSWERED;
  return new ReasonedException(HttpStatus.CONFLICT, code, [
    {
      code,
      message:
        'Câu hỏi này đã được trả lời. Vui lòng tải lại trang để đọc câu trả lời.',
    },
  ]);
}
