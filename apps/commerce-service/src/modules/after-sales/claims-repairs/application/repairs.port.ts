import type { ClaimStartBlock, IssuedPartDecision } from '@app/contracts';
import type { EndedWork } from '../../../shared/ring-production/end-production';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';
import type { ClaimDays } from '../../claims-shared/domain/claim-decisions';
import type { StoredClaim } from '../../claims-shared/domain/stored-claim';

export const REPAIRS = Symbol('REPAIRS');

/** Asked before anything is locked. Nobody in `jewelerIds`: nobody can work, or nobody knows who can. */
export interface Workshop {
  readonly jewelerIds: readonly string[];
  readonly managerIds: readonly string[];
  readonly holidays: readonly string[];
}

export type StartedRepair =
  | { readonly work: EndedWork; readonly at: Date }
  /** `isNews`: nobody was told about this reason since the customer agreed. */
  | {
      readonly waitsFor: ClaimStartBlock;
      readonly isNews: boolean;
      readonly code: string;
    };

export interface StopRepair {
  readonly claimId: string;
  readonly actorUserId: string;
  readonly reason: string;
  readonly issuedParts: readonly IssuedPartDecision[];
  readonly days: ClaimDays;
  readonly clock: () => Date;
}

export interface StoppedRepair {
  readonly claim: StoredClaim;
  /** Absent: it was stopped already by the same request. */
  readonly work?: EndedWork;
  /** Orders that miss something now. */
  readonly shortOrders: readonly ShortOrder[];
}

export interface Repairs {
  /** Agreed, with the ring here and without a work order. The one that waits longest is first. */
  findReady(): Promise<string[]>;
  /** One work order with its stones, or why not. Undefined: another process was faster. */
  start(
    claimId: string,
    workshop: Workshop,
    clock: () => Date,
  ): Promise<StartedRepair | undefined>;
  stop(request: StopRepair): Promise<StoppedRepair>;
}
