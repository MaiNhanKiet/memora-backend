import type {
  GetFullOrderHandoverForRingItemResponse,
  HandoverRingVersion,
} from '@app/contracts';

export const HANDOVER_PROOF_REPOSITORY = Symbol('HANDOVER_PROOF_REPOSITORY');

export interface VerifiedPickupProof {
  readonly orderId: string;
  readonly handoverId: string;
  readonly completedAt: Date;
  readonly finalConfirmationId: string;
  readonly items: readonly HandoverRingVersion[];
}

export interface HandoverProofRepository {
  findPickupProof(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
  findCompletedOrderIdByRingItemId(
    ringItemId: string,
  ): Promise<string | undefined>;
  findPickupProofByOrder(
    orderId: string,
  ): Promise<VerifiedPickupProof | undefined>;
}
