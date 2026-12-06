import type {
  ConsumeMemoryPinResetOtpRequest,
  ConsumeMemoryInviteOtpRequest,
  MemoryInviteOtpRequest,
  MemoryPinResetOtpRequest,
  PinResetChallenge,
} from '@app/contracts';

export const MEMORY_PIN_RESET_OTP = Symbol('MEMORY_PIN_RESET_OTP');

export interface MemoryPinResetOtp {
  issue(request: MemoryPinResetOtpRequest): Promise<PinResetChallenge>;
  consume(request: ConsumeMemoryPinResetOtpRequest): Promise<void>;
  issueInvitation(request: MemoryInviteOtpRequest): Promise<PinResetChallenge>;
  consumeInvitation(request: ConsumeMemoryInviteOtpRequest): Promise<void>;
}
