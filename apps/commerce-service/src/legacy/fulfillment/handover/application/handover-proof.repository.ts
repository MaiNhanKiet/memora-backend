import type {
  DeliveryProofDetail,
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
  readonly deliveryProof?: DeliveryProofDetail;
}

export interface HandoverProofRepository {
  findProofForRing(
    ringItemId: string,
    handoverId: string,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
  findCompletedOrderIdByRingItemId(ringItemId: string): Promise<
    | {
        orderId: string;
        completedAt: Date;
        memoryActivationOutcome?: GetFullOrderHandoverForRingItemResponse['memoryActivationOutcome'];
      }
    | undefined
  >;
  findFullOrderProofByOrder(
    orderId: string,
  ): Promise<VerifiedHandoverProof | undefined>;
}
