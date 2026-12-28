import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  ProductionOrderGemstone,
  ProductionOrderRing,
  StartClaimRepairResponse,
  WorkOrderPlanningRoute,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  ClaimRepairInput,
  ClaimRepairRouteOptions,
  ClaimWorkOrderRepository,
} from '../application/claim-work-order.repository';
import type { ClaimRepairFacts } from '../application/claim-work-order.repository';
import {
  assertActiveRoute,
  resolveProductionSteps,
} from './work-order-snapshots';

/** Same reason code the after-sales claims use; the claim policy owns its meaning. */
const ORIGINAL_PACKAGE_MISSING = 'ORIGINAL_PACKAGE_MISSING';
const REPAIR_DECISION = 'REPAIR_STARTED';

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function gemstones(value: unknown): ProductionOrderGemstone[] {
  const items: unknown[] = Array.isArray(value) ? value : [];
  return items.flatMap((item) => {
    const gem = record(item);
    return typeof gem?.gemstoneOptionId === 'string' &&
      typeof gem.quantity === 'number'
      ? [
          {
            gemstoneOptionId: gem.gemstoneOptionId,
            quantity: gem.quantity,
            ...(typeof gem.certifiedGemstoneId === 'string' && {
              certifiedGemstoneId: gem.certifiedGemstoneId,
            }),
          },
        ]
      : [];
  });
}

@Injectable()
export class PrismaClaimWorkOrderRepository implements ClaimWorkOrderRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  planClaimRepair(
    input: ClaimRepairInput,
    rules: (facts: ClaimRepairFacts) => void,
  ): Promise<StartClaimRepairResponse> {
    const { claimId, requestId, routeId, reason, managerId } = input;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.lockKey}::text, 0))`;
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: {
          status: true,
          claim_type: true,
          order_id: true,
          ring_item_id: true,
        },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = record(event.metadata_json);
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'RESOLUTION' ||
          event.decision_code !== REPAIR_DECISION ||
          event.actor_user_id !== managerId ||
          event.reason !== reason ||
          stored?.routeId !== routeId ||
          typeof stored.workOrderId !== 'string' ||
          typeof stored.workOrderNo !== 'string' ||
          typeof stored.productionAttemptId !== 'string'
        ) {
          throw new ConflictException('REQUEST_ID_IN_USE');
        }
        return {
          workOrderId: stored.workOrderId,
          workOrderNo: stored.workOrderNo,
          productionAttemptId: stored.productionAttemptId,
          status: 'PLANNED',
        };
      }
      const { parent, original, pkg, targetSize, ringGemstones, ring } =
        await this.context(tx, claimId, claim, rules);
      // PRODU-012 route rules: same template as the original, ACTIVE, valid steps for the ring.
      const route = await tx.production_routes.findUnique({
        where: { id: routeId },
      });
      if (
        !route ||
        route.ring_template_id !== original.production_routes.ring_template_id
      ) {
        throw new ConflictException('Route does not match the locked template');
      }
      assertActiveRoute(route);
      if (
        input.expectedRouteVersion !== undefined &&
        route.version_no !== input.expectedRouteVersion
      ) {
        throw new ConflictException(`ROUTE_CHANGED:${route.version_no}`);
      }
      const steps = resolveProductionSteps(route.steps_json, ring);
      const last = await tx.production_attempts.aggregate({
        where: { ring_item_id: claim.ring_item_id },
        _max: { attempt_no: true },
      });
      const attempt = await tx.production_attempts.create({
        data: {
          ring_item_id: claim.ring_item_id,
          claim_id: claimId,
          parent_attempt_id: parent.id,
          attempt_no: (last._max.attempt_no ?? 0) + 1,
          attempt_type: 'AFTER_SALES',
          reason,
          created_by_user_id: managerId,
        },
      });
      const work = await tx.work_orders.create({
        data: {
          work_order_no: `WO-CL-${randomUUID()}`,
          order_id: claim.order_id,
          ring_item_id: claim.ring_item_id,
          claim_id: claimId,
          production_attempt_id: attempt.id,
          production_package_id: pkg.id,
          production_route_id: route.id,
          route_version_no: route.version_no,
          created_by_user_id: managerId,
          work_order_steps: {
            create: steps.map((step) => ({
              sequence_no: step.sequenceNo,
              step_code: step.code,
              step_name: step.name,
              required_permission_code: 'PRODUCTION_STEP_EXECUTE',
              required_skills_snapshot_json: step.requiredSkills.map(
                (skill) => ({ ...skill }),
              ),
              // No materials: a repair never allocates or consumes Commerce stock.
              step_snapshot_json: {
                instructions: step.instructions ?? null,
                ring: {
                  targetSize,
                  gemstones: ringGemstones.map((gem) => ({ ...gem })),
                },
                materials: [],
              },
            })),
          },
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: REPAIR_DECISION,
          actor_user_id: managerId,
          reason,
          metadata_json: {
            workOrderId: work.id,
            workOrderNo: work.work_order_no,
            productionAttemptId: attempt.id,
            parentAttemptId: parent.id,
            packageId: pkg.id,
            routeId: route.id,
            routeVersion: route.version_no,
          },
        },
      });
      return {
        workOrderId: work.id,
        workOrderNo: work.work_order_no,
        productionAttemptId: attempt.id,
        status: 'PLANNED',
      };
    });
  }

  async listClaimRepairRoutes(
    claimId: string,
    rules: (facts: ClaimRepairFacts) => void,
  ): Promise<ClaimRepairRouteOptions> {
    const claim = await this.prisma.claims.findUnique({
      where: { id: claimId },
      select: { status: true, claim_type: true, ring_item_id: true },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    const { original, ring } = await this.context(
      this.prisma,
      claimId,
      claim,
      rules,
    );
    const now = new Date();
    const [routes, skills] = await Promise.all([
      this.prisma.production_routes.findMany({
        where: {
          ring_template_id: original.production_routes.ring_template_id,
          status: 'ACTIVE',
          AND: [
            {
              OR: [{ effective_from: null }, { effective_from: { lte: now } }],
            },
            { OR: [{ effective_to: null }, { effective_to: { gt: now } }] },
          ],
        },
        orderBy: [{ route_code: 'asc' }, { version_no: 'desc' }],
      }),
      this.prisma.jeweler_skills.findMany({
        where: {
          active: true,
          verified_at: { not: null },
          OR: [{ expires_at: null }, { expires_at: { gt: now } }],
        },
        select: { jeweler_user_id: true, skill_code: true, level: true },
      }),
    ]);
    const byJeweler = new Map<string, Map<string, number>>();
    for (const skill of skills) {
      const known =
        byJeweler.get(skill.jeweler_user_id) ?? new Map<string, number>();
      known.set(
        skill.skill_code,
        Math.max(skill.level, known.get(skill.skill_code) ?? 0),
      );
      byJeweler.set(skill.jeweler_user_id, known);
    }
    const result: WorkOrderPlanningRoute[] = [];
    for (const row of routes) {
      try {
        // A repair never engraves again, so no laser step is forced.
        const steps = resolveProductionSteps(row.steps_json, ring);
        const required = steps.flatMap((step) => step.requiredSkills);
        result.push({
          routeId: row.id,
          routeCode: row.route_code,
          name: row.name,
          version: row.version_no,
          steps: steps.map(({ code, name, sequenceNo, requiredSkills }) => ({
            code,
            name,
            sequenceNo,
            requiredSkills,
          })),
          eligibleJewelerIds: [...byJeweler]
            .filter(([, known]) =>
              required.every(
                ({ skillCode, minLevel }) =>
                  (known.get(skillCode) ?? 0) >= minLevel,
              ),
            )
            .map(([id]) => id)
            .sort(),
        });
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
      }
    }
    return { routes: result };
  }

  /** Claim facts, rules and the original production the repair is built on. */
  private async context(
    tx: Prisma.TransactionClient,
    claimId: string,
    claim: { status: string; claim_type: string; ring_item_id: string },
    rules: (facts: ClaimRepairFacts) => void,
  ) {
    const latest = await tx.chain_of_custody_events.findFirst({
      where: { claim_id: claimId },
      orderBy: [{ handoff_at: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
      select: { to_holder_type: true },
    });
    const claimWork = await tx.work_orders.findMany({
      where: { claim_id: claimId },
      select: {
        status: true,
        production_attempts: { select: { status: true } },
      },
    });
    rules({
      status: claim.status,
      claimType: claim.claim_type,
      latestHolderType: latest?.to_holder_type,
      claimWorkOrders: claimWork.map((work) => ({
        status: work.status,
        attemptStatus: work.production_attempts.status,
      })),
    });
    // The original production: the latest successful attempt of the ring and its package.
    const parent = await tx.production_attempts.findFirst({
      where: { ring_item_id: claim.ring_item_id, status: 'COMPLETED' },
      orderBy: { attempt_no: 'desc' },
    });
    const original = parent
      ? await tx.work_orders.findFirst({
          where: {
            production_attempt_id: parent.id,
            production_package_id: { not: null },
          },
          orderBy: { created_at: 'asc' },
          include: {
            production_packages: true,
            production_routes: true,
            work_order_steps: { orderBy: { sequence_no: 'asc' } },
          },
        })
      : null;
    const snapshot = record(original?.work_order_steps[0]?.step_snapshot_json);
    const ringSnapshot = record(snapshot?.ring);
    const pkg = original?.production_packages;
    if (
      !parent ||
      !original ||
      !pkg ||
      typeof ringSnapshot?.targetSize !== 'number'
    ) {
      throw new ConflictException(ORIGINAL_PACKAGE_MISSING);
    }
    const targetSize = ringSnapshot.targetSize;
    const ringGemstones = gemstones(ringSnapshot.gemstones);
    const resized = original.work_order_steps.some(
      ({ step_code }) => step_code === 'RESIZE',
    );
    // Only "standard size equals target size" matters to the route rules.
    const ring: ProductionOrderRing = {
      ringItemId: claim.ring_item_id,
      ringItemVersionId: pkg.ring_item_version_id,
      ringTemplateId: original.production_routes.ring_template_id,
      templateVariantId: pkg.template_variant_id,
      standardSize: resized ? targetSize - 1 : targetSize,
      targetSize,
      gemstones: ringGemstones,
    };
    return { parent, original, pkg, targetSize, ringGemstones, ring };
  }
}
