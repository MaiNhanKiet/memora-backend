import type {
  ClaimQcChecklist,
  ClaimQcDisposition,
  ClaimQcResult,
  RecordClaimQcResponse,
  StartClaimRepairResponse,
} from '@app/contracts';

export const CLAIM_WORK_ORDER_REPOSITORY = Symbol(
  'CLAIM_WORK_ORDER_REPOSITORY',
);

export interface ClaimRepairInput {
  readonly claimId: string;
  readonly requestId: string;
  readonly routeId: string;
  readonly reason: string;
  readonly managerId: string;
  /** Advisory lock key of the claim; the same lock serializes the claim's custody events. */
  readonly lockKey: string;
}

/** What the claim looks like inside the planning transaction. The caller owns the rules. */
export interface ClaimRepairFacts {
  readonly status: string;
  readonly claimType: string;
  /** `to_holder_type` of the latest custody event; undefined before any. */
  readonly latestHolderType?: string;
  readonly claimWorkOrders: readonly {
    readonly status: string;
    readonly attemptStatus: string;
  }[];
}

export interface ClaimWorkOrderRepository {
  /**
   * AFTER-010 in one transaction: locks the claim, replays by requestId, calls `rules` (it
   * throws when the claim may not be repaired), then creates the AFTER_SALES attempt and the
   * claim Work Order on the original Production Package. Commerce is never involved.
   */
  planClaimRepair(
    input: ClaimRepairInput,
    rules: (facts: ClaimRepairFacts) => void,
  ): Promise<StartClaimRepairResponse>;

  /**
   * AFTER-011 in one transaction: locks the claim, replays by requestId, calls `rules`, then
   * records the AFTER_SALES QC of the claim's completed repair. PASS completes the attempt and
   * moves the claim to READY_FOR_RETURN. FAIL + REWORK reopens the repair Work Order.
   */
  recordClaimQc(
    input: ClaimQcInput,
    rules: (facts: ClaimQcFacts) => void,
  ): Promise<RecordClaimQcResponse>;
}

export interface ClaimQcPhoto {
  readonly uploadId: string;
  readonly key: string;
  readonly contentType: string;
}

export interface ClaimQcInput {
  readonly claimId: string;
  /** Idempotency key and QC result id. */
  readonly requestId: string;
  readonly reviewerId: string;
  readonly lockKey: string;
  readonly result: ClaimQcResult;
  readonly checklist: ClaimQcChecklist;
  readonly notes?: string;
  readonly disposition?: ClaimQcDisposition;
  readonly photos: readonly ClaimQcPhoto[];
}

export interface ClaimQcFacts {
  readonly status: string;
  readonly claimType: string;
}
