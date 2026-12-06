import type {
  GetFullOrderHandoverForRingItemResponse,
  HandoverRingVersion,
} from '@app/contracts';

export const HANDOVER_PROOF_REPOSITORY = Symbol('HANDOVER_PROOF_REPOSITORY');

export interface VerifiedHandoverProof {
  readonly handoverType: 'SALE_PICKUP' | 'SALE_DELIVERY';
  readonly orderId: string;
  readonly handoverId: string;
  readonly completedAt: Date;
  readonly finalConfirmationId: string;
  readonly items: readonly HandoverRingVersion[];
}

export interface HandoverProofRepository {
  findProofForRing(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
  findCompletedOrderIdByRingItemId(
    ringItemId: string,
  ): Promise<string | undefined>;
  findFullOrderProofByOrder(
    orderId: string,
  ): Promise<VerifiedHandoverProof | undefined>;
}
