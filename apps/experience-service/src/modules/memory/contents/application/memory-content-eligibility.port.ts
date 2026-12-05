import type { VerifiedActor } from '@app/contracts';

export const MEMORY_CONTENT_ELIGIBILITY = Symbol('MEMORY_CONTENT_ELIGIBILITY');

export interface MemoryContentEligibility {
  check(ringItemId: string, actor: VerifiedActor): Promise<boolean>;
}
