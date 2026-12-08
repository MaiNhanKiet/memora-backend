import type {
  ActivateMemoryAfterHandoverRequest,
  VerifiedActor,
} from '@app/contracts';

export const MEMORY_ACTIVATION_ELIGIBILITY = Symbol(
  'MEMORY_ACTIVATION_ELIGIBILITY',
);

export interface MemoryActivationEligibility {
  isEligible(ringItemId: string, actor: VerifiedActor): Promise<boolean>;
  /**
   * Sale handover of the ring item (Operations proof only): `completedAt` is set when it is
   * completed and Operations returned the timestamp.
   */
  getHandoverCompletion(
    ringItemId: string,
  ): Promise<{ completed: boolean; completedAt?: Date }>;
  getHandoverOwner(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<string | undefined>;
}
