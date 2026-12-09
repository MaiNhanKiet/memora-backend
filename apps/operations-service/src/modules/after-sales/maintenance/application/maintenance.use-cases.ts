import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isValidPagination } from '@app/common';
import {
  PURCHASED_MAINTENANCE_PLAN_STATUSES,
  type ClaimMaintenanceEligibilityResponse,
  type EnsurePurchasedMaintenancePlanResponse,
  type GetSoldRingEntitlementContextRequest,
  type ListPurchasedMaintenancePlansRequest,
} from '@app/contracts';
import { GetFullOrderHandoverUseCase } from '../../../fulfillment/handover/application/get-full-order-handover.use-case';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  isMaintenanceQuotaExhausted,
  maintenanceCycleAt,
  remainingMaintenanceUses,
} from './maintenance-quota';
import {
  MAINTENANCE_REPOSITORY,
  type MaintenanceRepository,
} from './maintenance.repository';

function uuid(value: string): string {
  if (!isUUID(value))
    throw new BadRequestException('Invalid maintenance identifier');
  return value.toLowerCase();
}

function optionalCode(value: string | undefined, maxLength: number) {
  if (value === undefined) return undefined;
  const code = value.trim().toUpperCase();
  if (!code || code.length > maxLength)
    throw new BadRequestException('Invalid maintenance code');
  return code;
}

@Injectable()
export class MaintenanceUseCases {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    @Inject(ORDER_MILESTONES)
    private readonly orders: OrderMilestones,
    @Inject(GetFullOrderHandoverUseCase)
    private readonly proofs: Pick<
      GetFullOrderHandoverUseCase,
      'executeFullOrderProofForOrder'
    >,
  ) {}

  list({
    page,
    limit,
    ringItemId,
    planCode,
    status,
  }: ListPurchasedMaintenancePlansRequest) {
    if (
      !isValidPagination(page, limit) ||
      page > 2147483647 ||
      (status !== undefined &&
        !PURCHASED_MAINTENANCE_PLAN_STATUSES.includes(status))
    )
      throw new BadRequestException('Invalid maintenance plan filters');

    return this.repository.list(
      {
        ringItemId: ringItemId === undefined ? undefined : uuid(ringItemId),
        planCode: optionalCode(planCode, 60),
        page,
        limit,
        status,
      },
      new Date(),
    );
  }

  async ensureForRing(
    ringItemId: string,
  ): Promise<EnsurePurchasedMaintenancePlanResponse> {
    const { proof, plans } = await this.readVerifiedSale({
      ringItemId: uuid(ringItemId),
    });
    if (!plans.length)
      throw new ConflictException('The ring has no purchased maintenance plan');
    const [result] = await this.repository.activate(
      proof.orderId,
      proof.handoverId,
      proof.completedAt,
      plans,
      new Date(),
    );
    return result;
  }

  async activateAfterHandover(orderId: string, handoverId: string) {
    const { proof, plans } = await this.readVerifiedSale({ orderId });
    if (proof.handoverId !== handoverId)
      throw new ConflictException('Sales handover proof changed');
    if (plans.length) {
      await this.repository.activate(
        proof.orderId,
        proof.handoverId,
        proof.completedAt,
        plans,
        new Date(),
      );
    }
  }

  async getActivationStatus(
    orderId: string,
    handoverId: string,
  ): Promise<'PENDING' | 'COMPLETED'> {
    const { proof, plans } = await this.readVerifiedSale({ orderId });
    if (proof.handoverId !== handoverId)
      throw new ConflictException('Sales pickup proof changed');
    return !plans.length ||
      (await this.repository.countActivated(plans)) === plans.length
      ? 'COMPLETED'
      : 'PENDING';
  }

  private async readVerifiedSale(
    request: GetSoldRingEntitlementContextRequest,
  ) {
    const sale = await this.orders.getSoldRingEntitlements(request);
    const proof = await this.proofs.executeFullOrderProofForOrder(sale.orderId);
    if (
      !proof ||
      proof.finalConfirmationId !== sale.finalConfirmationId ||
      proof.completedAt.toISOString() !== sale.handedOverAt ||
      proof.items.length !== sale.items.length ||
      !proof.items.every((item) =>
        sale.items.some(
          (sold) =>
            sold.ringItemId === item.ringItemId &&
            sold.ringItemVersionId === item.ringItemVersionId,
        ),
      )
    )
      throw new ConflictException(
        'Verified full-order handover does not match the sale',
      );

    const plans = sale.plans ?? [];
    if (
      request.ringItemId &&
      plans.some((plan) => plan.ringItemId !== request.ringItemId)
    ) {
      throw new ConflictException(
        'Purchased maintenance plan does not match the ring',
      );
    }
    return { proof, plans };
  }

  getClaimEligibility(
    rawClaimId: string,
    customerIdentityId: string,
    rawServiceCode?: string,
  ): Promise<ClaimMaintenanceEligibilityResponse> {
    const claimId = uuid(rawClaimId);
    const serviceCode = optionalCode(rawServiceCode, 80);
    return this.evaluateClaim(claimId, customerIdentityId, serviceCode);
  }

  /**
   * Same balances for a caller that has already authorized the claim (owner or Manager scope),
   * such as the AFTER-014/022 eligibility preview. No service code is checked.
   */
  getAuthorizedClaimEligibility(
    rawClaimId: string,
  ): Promise<ClaimMaintenanceEligibilityResponse> {
    return this.evaluateClaim(uuid(rawClaimId), undefined);
  }

  private async evaluateClaim(
    claimId: string,
    customerIdentityId: string | undefined,
    serviceCode?: string,
  ): Promise<ClaimMaintenanceEligibilityResponse> {
    const { ringItemId, submittedAt, record } =
      await this.repository.getOwnClaimContext(claimId, customerIdentityId);
    const summary = {
      claimId,
      ringItemId,
      eligible: false,
      maxBenefits: 0,
      used: 0,
      reserved: 0,
      remaining: 0,
    };
    if (!record) return { ...summary, reason: 'PLAN_NOT_AVAILABLE' };
    const { plan, coverage } = record;
    const terms = {
      ...summary,
      plan,
      coveredServices: coverage.coveredServices,
      excludedServices: coverage.excludedServices,
      maxBenefits: coverage.maxCompletedBenefits,
    };
    const cycle = maintenanceCycleAt(plan, coverage.periodMonths, submittedAt);
    if ('reason' in cycle) return { ...terms, reason: cycle.reason };
    const { start, end } = cycle;
    const usage = await this.repository.countUsage(
      plan.maintenancePlanId,
      claimId,
      start,
      end,
    );
    const balances = {
      ...terms,
      periodStartsAt: start.toISOString(),
      periodEndsAt: end.toISOString(),
      used: usage.used,
      reserved: usage.reserved,
      remaining: remainingMaintenanceUses(coverage, usage),
    };
    if (serviceCode && !coverage.coveredServices?.includes(serviceCode)) {
      return { ...balances, reason: 'SERVICE_NOT_COVERED' };
    }
    if (isMaintenanceQuotaExhausted(coverage, usage)) {
      return { ...balances, reason: 'QUOTA_EXHAUSTED' };
    }
    return { ...balances, eligible: true, reason: 'ELIGIBLE' };
  }
}
