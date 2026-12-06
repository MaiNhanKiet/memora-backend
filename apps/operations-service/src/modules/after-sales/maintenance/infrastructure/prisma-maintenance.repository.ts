import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { addHoChiMinhCalendarMonths, getPaginationOffset } from '@app/common';
import {
  PURCHASED_MAINTENANCE_PLAN_STATUSES,
  type ListPurchasedMaintenancePlansRequest,
  type PurchasedMaintenancePlanStatus,
  type SoldMaintenancePlan,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  MaintenanceCoverage,
  MaintenancePlanRecord,
  MaintenanceRepository,
} from '../application/maintenance.repository';

const PLAN_SELECT = {
  id: true,
  ring_item_id: true,
  purchased_quote_item_id: true,
  plan_code: true,
  plan_name: true,
  status: true,
  starts_at: true,
  ends_at: true,
  activated_at: true,
  coverage_json: true,
} satisfies Prisma.maintenance_plansSelect;

type PlanRow = Prisma.maintenance_plansGetPayload<{
  select: typeof PLAN_SELECT;
}>;

function isStatus(value: string): value is PurchasedMaintenancePlanStatus {
  return PURCHASED_MAINTENANCE_PLAN_STATUSES.some((status) => status === value);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value))
    throw new ConflictException('Invalid maintenance coverage');
  const values: readonly unknown[] = value;
  return values.map((item) => {
    if (typeof item !== 'string')
      throw new ConflictException('Invalid maintenance coverage');
    return item;
  });
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function readCoverage(value: Prisma.JsonValue): MaintenanceCoverage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ConflictException('Invalid maintenance coverage');
  }
  const {
    policyVersion,
    coveredServices,
    excludedServices,
    maxCompletedBenefits,
    periodMonths,
    durationMonths,
  } = value;
  if (
    typeof policyVersion !== 'string' ||
    !positiveInteger(maxCompletedBenefits) ||
    !positiveInteger(periodMonths) ||
    (durationMonths !== undefined && !positiveInteger(durationMonths))
  )
    throw new ConflictException('Invalid maintenance coverage');
  return {
    policyVersion,
    coveredServices: stringList(coveredServices),
    excludedServices: stringList(excludedServices),
    maxCompletedBenefits,
    periodMonths,
    ...(durationMonths !== undefined && { durationMonths }),
  };
}

function mapPlan(row: PlanRow, at: Date): MaintenancePlanRecord {
  const coverage = readCoverage(row.coverage_json);
  if (!isStatus(row.status))
    throw new ConflictException('Invalid maintenance plan status');
  return {
    coverage,
    plan: {
      maintenancePlanId: row.id,
      ringItemId: row.ring_item_id,
      planCode: row.plan_code,
      planName: row.plan_name,
      policyVersion: coverage.policyVersion,
      status:
        row.status === 'ACTIVE' && row.ends_at && row.ends_at <= at
          ? 'EXPIRED'
          : row.status,
      startsAt: row.starts_at?.toISOString(),
      endsAt: row.ends_at?.toISOString(),
      activatedAt: row.activated_at?.toISOString(),
    },
  };
}

@Injectable()
export class PrismaMaintenanceRepository implements MaintenanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    {
      ringItemId,
      planCode,
      status,
      page,
      limit,
    }: Omit<ListPurchasedMaintenancePlansRequest, 'actor'>,
    now: Date,
  ) {
    const expiredActive = { status: 'ACTIVE', ends_at: { lte: now } };
    const where: Prisma.maintenance_plansWhereInput = {
      purchased_quote_item_id: { not: null },
      ring_item_id: ringItemId,
      plan_code: planCode,
      ...(status === 'EXPIRED'
        ? { OR: [{ status }, expiredActive] }
        : status === 'ACTIVE'
          ? { status, OR: [{ ends_at: null }, { ends_at: { gt: now } }] }
          : { status }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.maintenance_plans.findMany({
        where,
        ...getPaginationOffset(page, limit),
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        select: PLAN_SELECT,
      }),
      this.prisma.maintenance_plans.count({ where }),
    ]);
    return {
      page,
      limit,
      total,
      items: rows.map((row) => mapPlan(row, now).plan),
    };
  }

  activate(
    orderId: string,
    handoverId: string,
    handedOverAt: Date,
    plans: readonly SoldMaintenancePlan[],
    now: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [proof] = await tx.$queryRaw<Array<{ completed_at: Date }>>`
        SELECT completed_at FROM fulfillment.handover_records
        WHERE id = ${handoverId}::uuid AND order_id = ${orderId}::uuid
          AND handover_scope = 'ORDER' AND handover_type IN ('SALE_PICKUP', 'SALE_DELIVERY')
          AND ring_item_id IS NULL AND claim_id IS NULL
        FOR UPDATE
      `;
      if (!proof || proof.completed_at.getTime() !== handedOverAt.getTime()) {
        throw new ConflictException('Sales handover proof does not match');
      }
      const results: Array<{
        plan: MaintenancePlanRecord['plan'];
        created: boolean;
      }> = [];
      for (const plan of plans) {
        results.push(await this.ensurePlan(tx, plan, handedOverAt, now));
      }
      return results;
    });
  }

  private async ensurePlan(
    tx: Prisma.TransactionClient,
    plan: SoldMaintenancePlan,
    startsAt: Date,
    now: Date,
  ) {
    const [existing, duplicate] = await tx.maintenance_plans.findMany({
      where: { purchased_quote_item_id: plan.quoteItemId },
      select: PLAN_SELECT,
      take: 2,
    });
    if (existing) {
      const record = mapPlan(existing, now);
      if (
        duplicate ||
        existing.ring_item_id !== plan.ringItemId ||
        existing.plan_code !== plan.planCode ||
        record.coverage.policyVersion !== plan.policyVersion
      )
        throw new ConflictException(
          'Purchased maintenance plan conflicts with existing activation',
        );
      return { plan: record.plan, created: false };
    }

    const endsAt = plan.durationMonths
      ? addHoChiMinhCalendarMonths(startsAt, plan.durationMonths)
      : null;
    const row = await tx.maintenance_plans.create({
      data: {
        ring_item_id: plan.ringItemId,
        purchased_quote_item_id: plan.quoteItemId,
        plan_code: plan.planCode,
        plan_name: plan.planName,
        starts_at: startsAt,
        activated_at: startsAt,
        ends_at: endsAt,
        status: endsAt && endsAt <= now ? 'EXPIRED' : 'ACTIVE',
        coverage_json: {
          policyVersion: plan.policyVersion,
          coveredServices: [...(plan.coveredServices ?? [])],
          excludedServices: [...(plan.excludedServices ?? [])],
          maxCompletedBenefits: plan.maxCompletedBenefits,
          periodMonths: plan.periodMonths,
          ...(plan.durationMonths !== undefined && {
            durationMonths: plan.durationMonths,
          }),
        },
      },
      select: PLAN_SELECT,
    });
    return { plan: mapPlan(row, now).plan, created: true };
  }

  async countActivated(plans: readonly SoldMaintenancePlan[]) {
    const rows = await this.prisma.maintenance_plans.findMany({
      select: { purchased_quote_item_id: true },
      distinct: ['purchased_quote_item_id'],
      where: {
        activated_at: { not: null },
        OR: plans.map((plan) => ({
          purchased_quote_item_id: plan.quoteItemId,
          ring_item_id: plan.ringItemId,
          plan_code: plan.planCode,
        })),
      },
    });
    return rows.length;
  }

  getOwnClaimContext(claimId: string, customerIdentityId: string) {
    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.claims.findFirst({
        where: {
          id: claimId,
          requester_customer_identity_id: customerIdentityId,
        },
        select: {
          ring_item_id: true,
          submitted_at: true,
          maintenance_plan_id: true,
        },
      });
      if (!claim || !claim.submitted_at)
        throw new NotFoundException('Claim not found');
      const row = await tx.maintenance_plans.findFirst({
        where: {
          ring_item_id: claim.ring_item_id,
          purchased_quote_item_id: { not: null },
          id: claim.maintenance_plan_id ?? undefined,
        },
        select: PLAN_SELECT,
        orderBy: [
          { activated_at: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
      });
      return {
        ringItemId: claim.ring_item_id,
        submittedAt: claim.submitted_at,
        record: row ? mapPlan(row, claim.submitted_at) : undefined,
      };
    });
  }

  async countUsage(
    maintenancePlanId: string,
    claimId: string,
    start: Date,
    end: Date,
  ) {
    const ledger = { maintenance_plan_id: maintenancePlanId };
    const range = { ...ledger, submitted_at: { gte: start, lt: end } };
    const closed = { status: 'CLOSED' };
    const reservedStatus = {
      status: { in: ['RESOLUTION_IN_PROGRESS', 'READY_FOR_RETURN'] },
    };
    const [used, reserved, totalUsed, totalReserved, reservedForClaim] =
      await this.prisma.$transaction([
        this.prisma.claims.count({ where: { ...range, ...closed } }),
        this.prisma.claims.count({ where: { ...range, ...reservedStatus } }),
        this.prisma.claims.count({ where: { ...ledger, ...closed } }),
        this.prisma.claims.count({ where: { ...ledger, ...reservedStatus } }),
        this.prisma.claims.count({
          where: { ...range, ...reservedStatus, id: claimId },
        }),
      ]);
    return {
      used,
      reserved,
      totalUsed,
      totalReserved,
      reservedForClaim: reservedForClaim > 0,
    };
  }
}
