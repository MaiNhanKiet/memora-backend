import type { WaitingClaim } from '../../claims-shared/application/claim-notices';

export const UNCOLLECTED_CLAIMS = Symbol('UNCOLLECTED_CLAIMS');

export interface UncollectedClaims {
  /** The oldest claims first, 100 at once. Only those where a reminder is due that was not marked. */
  find(now: Date): Promise<string[]>;
  /** Marks the reminder that is due now. Undefined when there is none, or somebody marked it already. */
  mark(
    claimId: string,
    clock: () => Date,
  ): Promise<
    { readonly claim: WaitingClaim; readonly day: number } | undefined
  >;
}
