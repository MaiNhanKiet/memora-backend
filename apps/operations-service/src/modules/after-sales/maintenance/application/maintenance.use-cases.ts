import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { addHoChiMinhCalendarMonths, isValidPagination } from '@app/common';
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

function periodAt(
  startsAt: Date,
  months: number,
  submittedAt: Date,
  endsAt?: Date,
) {
  let index = 0;
  let start = startsAt;
  let end = addHoChiMinhCalendarMonths(startsAt, months);
  while (end <= submittedAt) {
    index++;
    start = end;
    end = addHoChiMinhCalendarMonths(startsAt, (index + 1) * months);
  }
  return { start, end: endsAt && endsAt < end ? endsAt : end };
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

  async activateAfterPickup(orderId: string, handoverId: string) {
    const { proof, plans } = await this.readVerifiedSale({ orderId });
    if (proof.handoverId !== handoverId)
      throw new ConflictException('Sales pickup proof changed');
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

  async getPickupActivationStatus(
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
        'Verified full-order pickup does not match the sale',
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

  async getClaimEligibility(
    rawClaimId: string,
    customerIdentityId: string,
    rawServiceCode?: string,
  ): Promise<ClaimMaintenanceEligibilityResponse> {
    const claimId = uuid(rawClaimId);
    const serviceCode = optionalCode(rawServiceCode, 80);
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
    if (
      !plan.startsAt ||
      !plan.activatedAt ||
      ['PENDING', 'SUSPENDED', 'CANCELLED'].includes(plan.status)
    ) {
      return { ...terms, reason: 'PLAN_NOT_ACTIVE' };
    }
    const startsAt = new Date(plan.startsAt);
    const endsAt = plan.endsAt ? new Date(plan.endsAt) : undefined;
    if (submittedAt < startsAt || (endsAt && submittedAt >= endsAt)) {
      return { ...terms, reason: 'OUTSIDE_PLAN_PERIOD' };
    }
    const { start, end } = periodAt(
      startsAt,
      coverage.periodMonths,
      submittedAt,
      endsAt,
    );
    const usage = await this.repository.countUsage(
      plan.maintenancePlanId,
      claimId,
      start,
      end,
    );
    const totalLimit = coverage.durationMonths
      ? coverage.maxCompletedBenefits *
        Math.ceil(coverage.durationMonths / coverage.periodMonths)
      : Infinity;
    const remaining = Math.max(
      0,
      Math.min(
        coverage.maxCompletedBenefits - usage.used - usage.reserved,
        totalLimit - usage.totalUsed - usage.totalReserved,
      ),
    );
    const balances = {
      ...terms,
      periodStartsAt: start.toISOString(),
      periodEndsAt: end.toISOString(),
      used: usage.used,
      reserved: usage.reserved,
      remaining,
    };
    if (serviceCode && !coverage.coveredServices?.includes(serviceCode)) {
      return { ...balances, reason: 'SERVICE_NOT_COVERED' };
    }
    if (!remaining && !usage.reservedForClaim) {
      return { ...balances, reason: 'QUOTA_EXHAUSTED' };
    }
    return { ...balances, eligible: true, reason: 'ELIGIBLE' };
  }
}
