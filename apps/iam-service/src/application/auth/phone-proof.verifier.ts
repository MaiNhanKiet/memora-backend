import { UnauthorizedException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { IAM_ERROR } from '@app/contracts';

export const PHONE_PROOF_VERIFIER = Symbol('PHONE_PROOF_VERIFIER');

/** The person must have entered the SMS code at most this long ago. */
export const PHONE_PROOF_MAX_AGE_SECONDS = 10 * 60;

export type PhoneProof = {
  /** Same value for the same token, however it is encoded; used to make it single use. */
  proofId: string;
  /** Normalized (`+84…`). */
  phone: string;
};

/** Checks that the caller controls a phone number. Single use is not checked here. */
export interface PhoneProofVerifier {
  verify(idToken: string): Promise<PhoneProof>;
}

export function phoneProofInvalid(): UnauthorizedException {
  return new UnauthorizedException(IAM_ERROR.PHONE_PROOF_INVALID);
}

/** An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
export function phoneVerificationUnavailable(): RpcException {
  return new RpcException({
    code: GrpcStatus.UNAVAILABLE,
    message: IAM_ERROR.PHONE_VERIFICATION_UNAVAILABLE,
  });
}
