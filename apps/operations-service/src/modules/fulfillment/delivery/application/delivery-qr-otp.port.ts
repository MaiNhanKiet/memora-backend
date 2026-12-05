import type {
  ConsumeDeliveryQrOtpRequest,
  DeliveryQrOtpRequest,
  DeliveryQrReissueChallenge,
} from '@app/contracts';

export const DELIVERY_QR_OTP = Symbol('DELIVERY_QR_OTP');

export interface DeliveryQrOtp {
  issue(request: DeliveryQrOtpRequest): Promise<DeliveryQrReissueChallenge>;
  consume(request: ConsumeDeliveryQrOtpRequest): Promise<{ verified: boolean }>;
}
