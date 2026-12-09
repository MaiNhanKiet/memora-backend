import type {
  ClaimPageResult,
  ListPurchasedMaintenancePlansRequest,
  PurchasedMaintenancePlan,
  SoldMaintenancePlan,
} from '@app/contracts';

export const MAINTENANCE_REPOSITORY = Symbol('MAINTENANCE_REPOSITORY');

export type MaintenanceCoverage = Pick<
  SoldMaintenancePlan,
  | 'policyVersion'
  | 'coveredServices'
  | 'excludedServices'
  | 'maxCompletedBenefits'
  | 'periodMonths'
  | 'durationMonths'
>;

export interface MaintenancePlanRecord {
  readonly plan: PurchasedMaintenancePlan;
  readonly coverage: MaintenanceCoverage;
}

export interface MaintenanceClaimContext {
  readonly ringItemId: string;
  readonly submittedAt: Date;
  readonly record?: MaintenancePlanRecord;
}

export interface MaintenanceUsage {
  readonly used: number;
  readonly reserved: number;
  readonly totalUsed: number;
  readonly totalReserved: number;
  readonly reservedForClaim: boolean;
}

export interface MaintenanceRepository {
  list(
    filters: Omit<ListPurchasedMaintenancePlansRequest, 'actor'>,
    now: Date,
  ): Promise<ClaimPageResult<PurchasedMaintenancePlan>>;
  activate(
    orderId: string,
    handoverId: string,
    handedOverAt: Date,
    plans: readonly SoldMaintenancePlan[],
    now: Date,
  ): Promise<
    ReadonlyArray<{ plan: PurchasedMaintenancePlan; created: boolean }>
  >;
  countActivated(plans: readonly SoldMaintenancePlan[]): Promise<number>;
  /**
   * 404 unless the claim belongs to the identity. `undefined` skips the owner filter: only for
   * a caller that has already authorized the claim (Manager scope, AFTER-014/022 preview).
   */
  getOwnClaimContext(
    claimId: string,
    customerIdentityId: string | undefined,
  ): Promise<MaintenanceClaimContext>;
  countUsage(
    maintenancePlanId: string,
    claimId: string,
    start: Date,
    end: Date,
  ): Promise<MaintenanceUsage>;
}
