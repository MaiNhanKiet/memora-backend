import { HttpException, type Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { codeOf } from './experience-grpc/asset-files';

/** 503 with a code. An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
export function outage(reason: string): RpcException {
  return new RpcException({ code: GrpcStatus.UNAVAILABLE, message: reason });
}

/**
 * 503 `reason` when another service fails; a refusal of `work` stays what it is. Only the code is
 * logged: a message may repeat content.
 */
export async function orOutage<T>(
  reason: string,
  logger: Logger,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof HttpException) throw error;
    logger.error(`${reason} (${codeOf(error)})`);
    throw outage(reason);
  }
}
