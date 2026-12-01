import type { GetFullOrderHandoverForRingItemResponse } from '@app/contracts';

export const HANDOVER_PROOF_REPOSITORY = Symbol('HANDOVER_PROOF_REPOSITORY');

export interface HandoverProofRepository {
  findPickupProof(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
  findCompletedOrderIdByRingItemId(
    ringItemId: string,
  ): Promise<string | undefined>;
}
