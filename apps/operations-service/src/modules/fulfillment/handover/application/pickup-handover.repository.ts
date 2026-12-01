import type { HandoverRingVersion } from '@app/contracts';

export const PICKUP_HANDOVER_REPOSITORY = Symbol('PICKUP_HANDOVER_REPOSITORY');

export interface PickupSession {
  id: string;
  orderId: string;
  status: string;
  expiresAt: Date;
  nonce: string;
  tokenHash: string;
  verifiedAt?: Date;
}

export interface PickupReceipt {
  id: string;
  completedAt: Date;
}

export interface PickupHandoverRepository {
  create(session: PickupSession, recipientName: string): Promise<PickupSession>;
  getSession(sessionId: string): Promise<PickupSession>;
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
