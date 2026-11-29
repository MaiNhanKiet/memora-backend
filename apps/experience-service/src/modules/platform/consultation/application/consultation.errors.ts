import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { ConsultationErrorCode } from '@app/contracts';

/** Stable code is the gRPC status message; the Gateway maps it to HTTP. */
export function conversationNotFound(): NotFoundException {
  const code: ConsultationErrorCode = 'CONVERSATION_NOT_FOUND';
  return new NotFoundException(code);
}

export function consultationRateLimited(): HttpException {
  const code: ConsultationErrorCode = 'CONSULTATION_RATE_LIMITED';
  return new HttpException(code, HttpStatus.TOO_MANY_REQUESTS);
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
