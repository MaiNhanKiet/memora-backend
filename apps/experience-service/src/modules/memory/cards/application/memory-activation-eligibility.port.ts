import type {
  ActivateMemoryAfterHandoverRequest,
  VerifiedActor,
} from '@app/contracts';

export const MEMORY_ACTIVATION_ELIGIBILITY = Symbol(
  'MEMORY_ACTIVATION_ELIGIBILITY',
);

export interface MemoryActivationEligibility {
  isEligible(ringItemId: string, actor: VerifiedActor): Promise<boolean>;
  /** True when the sale handover of the ring item is completed (Operations proof only). */
  isHandoverCompleted(ringItemId: string): Promise<boolean>;
  getHandoverOwner(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<string | undefined>;
}
