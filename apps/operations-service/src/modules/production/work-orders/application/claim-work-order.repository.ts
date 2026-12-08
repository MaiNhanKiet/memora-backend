import type {
  StartClaimRepairResponse,
  WorkOrderPlanningRoute,
} from '@app/contracts';

export const CLAIM_WORK_ORDER_REPOSITORY = Symbol(
  'CLAIM_WORK_ORDER_REPOSITORY',
);

export interface ClaimRepairInput {
  readonly claimId: string;
  readonly requestId: string;
  readonly routeId: string;
  readonly reason: string;
  /** The route version the Manager saw in the options; a mismatch is 409 ROUTE_CHANGED. */
  readonly expectedRouteVersion?: number;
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

export interface ClaimRepairRouteOptions {
  readonly routes: WorkOrderPlanningRoute[];
}

export interface ClaimWorkOrderRepository {
  /** Routes a repair could use now. Runs the same `rules` as planClaimRepair, writes nothing. */
  listClaimRepairRoutes(
    claimId: string,
    rules: (facts: ClaimRepairFacts) => void,
  ): Promise<ClaimRepairRouteOptions>;

  /**
   * AFTER-010 in one transaction: locks the claim, replays by requestId, calls `rules` (it
   * throws when the claim may not be repaired), then creates the AFTER_SALES attempt and the
   * claim Work Order on the original Production Package. Commerce is never involved.
   */
  planClaimRepair(
    input: ClaimRepairInput,
    rules: (facts: ClaimRepairFacts) => void,
  ): Promise<StartClaimRepairResponse>;
}
