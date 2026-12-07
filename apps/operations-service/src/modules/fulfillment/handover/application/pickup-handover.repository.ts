import type { HandoverRingVersion } from '@app/contracts';

export const PICKUP_HANDOVER_REPOSITORY = Symbol('PICKUP_HANDOVER_REPOSITORY');

export const PICKUP_VERIFICATION_MS = 15 * 60_000;

export interface PickupSession {
  id: string;
  orderId: string;
  appointmentId?: string;
  status: string;
  expiresAt: Date;
  nonce: string;
  tokenHash: string;
  verifiedAt?: Date;
}

export interface PickupQrOtpReissue {
  requestId: string;
  challengeId: string;
}

export interface PickupReceipt {
  id: string;
  completedAt: Date;
}

export interface PickupHandoverRepository {
  create(
    session: PickupSession,
    recipientName: string,
    expectedSessionId?: string,
    reason?: string,
    otpReissue?: PickupQrOtpReissue,
  ): Promise<PickupSession>;
  findReissued(
    orderId: string,
    requestId: string,
    expectedSessionId: string,
    challengeId: string,
  ): Promise<PickupSession | undefined>;
  getSession(sessionId: string): Promise<PickupSession>;
  getSessionReceipt(sessionId: string): Promise<PickupReceipt | undefined>;
  isRecoveryPending(orderId: string): Promise<boolean>;
  getOrderProgress(
    orderId: string,
  ): Promise<{ session?: PickupSession; receipt?: PickupReceipt }>;
  verify(session: PickupSession, verifierId: string): Promise<PickupSession>;
  complete(
    session: PickupSession,
    actorId: string,
    finalConfirmationId: string,
    items: HandoverRingVersion[],
    notes?: string,
  ): Promise<PickupReceipt>;
}
