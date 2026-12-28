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

/** A session of the order's history; never carries token material. */
export interface PickupSessionHistoryItem {
  session: PickupSession;
  createdAt: Date;
  completedAt?: Date;
}

export interface PickupSessionHistory {
  /** Newest first. */
  items: PickupSessionHistoryItem[];
  /** The unfinished session a reissue (`expectedSessionId`) must name. */
  currentSessionId?: string;
  handedOver: boolean;
}

/**
 * The reissue rule of `create` with an `expectedSessionId`: the order is not handed over, the
 * session is the current unfinished one and the Store has not just verified it (a VERIFIED
 * session whose 15-minute window ran out reads as EXPIRED and may be replaced).
 */
export function isPickupSessionReplaceable(
  session: Pick<PickupSession, 'id' | 'status'>,
  currentSessionId: string | undefined,
  handedOver: boolean,
): boolean {
  return (
    !handedOver &&
    session.id === currentSessionId &&
    session.status !== 'VERIFIED'
  );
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
  listSessionHistory(orderId: string): Promise<PickupSessionHistory>;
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
