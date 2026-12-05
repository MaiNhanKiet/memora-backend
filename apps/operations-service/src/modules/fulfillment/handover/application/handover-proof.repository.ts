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
  findPickupProof(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
  findCompletedOrderIdByRingItemId(
    ringItemId: string,
  ): Promise<string | undefined>;
  /**
   * The verified full-order handover proof of an order. Only the store pickup reader
   * exists today; a delivery reader (FULFI-012) plugs in here and sets `handoverType`.
   */
  findFullOrderProofByOrder(
    orderId: string,
  ): Promise<VerifiedHandoverProof | undefined>;
}
