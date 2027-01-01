import { HttpStatus } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ReasonedException, type ErrorReason } from '@app/common';
import { KNOWLEDGE_REASONS } from '@app/contracts';

const REFUSALS = {
  [KNOWLEDGE_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy tài liệu này.',
  },
  [KNOWLEDGE_REASONS.FILE_USED]: {
    status: HttpStatus.CONFLICT,
    message: 'Tệp này đã thuộc một tài liệu khác. Vui lòng tải tệp lên lại.',
  },
  [KNOWLEDGE_REASONS.WRONG_STATUS]: {
    status: HttpStatus.CONFLICT,
    message:
      'Tài liệu đang ở trạng thái không làm được việc này. Vui lòng tải lại trang.',
  },
} as const;

export function knowledgeRefusal(
  code: keyof typeof REFUSALS,
): ReasonedException {
  const { status, message } = REFUSALS[code];
  return new ReasonedException(status, code, [{ code, message }]);
}

/** The message names the document, so the Manager finds it. */
export function contentExists(title: string): ReasonedException {
  const code = KNOWLEDGE_REASONS.CONTENT_EXISTS;
  return new ReasonedException(HttpStatus.CONFLICT, code, [
    { code, message: `Nội dung tệp này đã có trong tài liệu “${title}”.` },
  ]);
}

export function invalidDocument(problems: ErrorReason[]): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    KNOWLEDGE_REASONS.INVALID,
    problems,
  );
}

/** 503. An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
export function knowledgeOutage(reason: string): RpcException {
  return new RpcException({ code: GrpcStatus.UNAVAILABLE, message: reason });
}
