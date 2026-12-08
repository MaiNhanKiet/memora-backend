import type {
  ActivateMemoryAfterHandoverRequest,
  GetFullOrderHandoverForRingItemResponse,
  VerifiedActor,
} from '@app/contracts';

export const MEMORY_ACTIVATION_ELIGIBILITY = Symbol(
  'MEMORY_ACTIVATION_ELIGIBILITY',
);

export interface MemoryActivationEligibility {
  isEligible(ringItemId: string, actor: VerifiedActor): Promise<boolean>;
  getHandoverCompletion(
    ringItemId: string,
  ): Promise<
    Pick<
      GetFullOrderHandoverForRingItemResponse,
      'completed' | 'memoryActivationOutcome'
    >
  >;
  getHandoverOwner(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<string | undefined>;
}
