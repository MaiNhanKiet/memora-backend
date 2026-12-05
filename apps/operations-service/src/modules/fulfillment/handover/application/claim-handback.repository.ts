import type { CompletePickupHandoverResponse } from '@app/contracts';

export const CLAIM_HANDBACK_REPOSITORY = Symbol('CLAIM_HANDBACK_REPOSITORY');
export interface ClaimHandbackSession {
  readonly id: string;
  readonly orderId: string;
  readonly claimId: string;
  readonly tokenHash: string;
  readonly nonce: string;
  readonly expiresAt: Date;
  readonly status: string;
  readonly verifiedAt?: Date;
}

export interface ClaimHandbackRepository {
  find(id: string): Promise<ClaimHandbackSession>;
  create(
    session: ClaimHandbackSession,
    recipientName: string,
    previousId?: string,
    reason?: string,
  ): Promise<ClaimHandbackSession>;
  verify(
    session: ClaimHandbackSession,
    userId: string,
  ): Promise<ClaimHandbackSession>;
  complete(
    session: ClaimHandbackSession,
    ringItemId: string,
    userId: string,
    notes?: string,
  ): Promise<CompletePickupHandoverResponse>;
}
