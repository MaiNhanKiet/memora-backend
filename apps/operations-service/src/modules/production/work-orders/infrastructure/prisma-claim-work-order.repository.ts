import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  ProductionOrderGemstone,
  ProductionOrderRing,
  RecordClaimQcResponse,
  StartClaimRepairResponse,
} from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimQcFacts,
  ClaimQcInput,
  ClaimRepairInput,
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
  constructor(private readonly prisma: PrismaService) {}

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
      const latest = await tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: [
          { handoff_at: 'desc' },
          { created_at: 'desc' },
          { id: 'desc' },
        ],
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
      const snapshot = record(
        original?.work_order_steps[0]?.step_snapshot_json,
      );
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

  recordClaimQc(
    input: ClaimQcInput,
    rules: (facts: ClaimQcFacts) => void,
  ): Promise<RecordClaimQcResponse> {
    const { claimId, requestId, reviewerId, result } = input;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.lockKey}::text, 0))`;
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: { status: true, claim_type: true, ring_item_id: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const existing = await tx.qc_results.findUnique({
        where: { id: requestId },
      });
      if (existing) {
        if (
          existing.claim_id !== claimId ||
          existing.qc_type !== 'AFTER_SALES' ||
          existing.reviewer_user_id !== reviewerId ||
          existing.result !== result
        ) {
          throw new ConflictException('REQUEST_ID_IN_USE');
        }
        return {
          qcResultId: existing.id,
          result: existing.result,
          claimStatus: claim.status,
        };
      }
      rules({ status: claim.status, claimType: claim.claim_type });
      const work = await tx.work_orders.findFirst({
        where: { claim_id: claimId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        include: {
          production_attempts: true,
          work_order_steps: { orderBy: { sequence_no: 'desc' }, take: 1 },
        },
      });
      if (
        !work ||
        work.status !== 'COMPLETED' ||
        work.production_attempts.status !== 'AWAITING_QC'
      ) {
        throw new ConflictException('REPAIR_NOT_COMPLETED');
      }
      // The reviewer may not have been assigned to, or worked on, any Work Order of this attempt.
      const lineage = {
        in: (
          await tx.work_orders.findMany({
            where: { production_attempt_id: work.production_attempt_id },
            select: { id: true },
          })
        ).map(({ id }) => id),
      };
      const [assigned, performed] = await Promise.all([
        tx.work_order_assignments.findFirst({
          where: { work_order_id: lineage, jeweler_user_id: reviewerId },
          select: { id: true },
        }),
        tx.work_order_steps.findFirst({
          where: {
            work_order_id: lineage,
            performed_by_user_id: reviewerId,
          },
          select: { id: true },
        }),
      ]);
      if (assigned || performed) {
        throw new ConflictException('QC_NOT_INDEPENDENT');
      }
      const now = new Date();
      const rework = result === 'FAIL';
      const photos = input.photos.map(({ uploadId, key, contentType }) => ({
        uploadId,
        key,
        contentType,
      }));
      await tx.qc_results.create({
        data: {
          id: requestId,
          ring_item_id: claim.ring_item_id,
          production_attempt_id: work.production_attempt_id,
          work_order_id: work.id,
          claim_id: claimId,
          qc_type: 'AFTER_SALES',
          reviewer_user_id: reviewerId,
          result,
          checklist_json: { checklist: { ...input.checklist }, photos },
          disposition: rework ? (input.disposition ?? 'REWORK') : null,
          notes: input.notes ?? null,
          inspected_at: now,
        },
      });
      const claimStatus = rework ? claim.status : 'READY_FOR_RETURN';
      if (rework) {
        // REWORK: the repair is reopened. The last step must be done and submitted again.
        const last = work.work_order_steps[0];
        await tx.production_attempts.update({
          where: { id: work.production_attempt_id },
          data: { status: 'IN_PROGRESS', completed_at: null },
        });
        await tx.work_orders.update({
          where: { id: work.id },
          data: { status: 'IN_PROGRESS', completed_at: null },
        });
        if (last) {
          await tx.work_order_steps.update({
            where: { id: last.id },
            data: {
              status: 'PENDING',
              started_at: null,
              completed_at: null,
              performed_by_user_id: null,
              result: null,
              note: null,
              step_data_json: {
                reworkFrom: {
                  qcResultId: requestId,
                  performedBy: last.performed_by_user_id,
                  completedAt: last.completed_at?.toISOString() ?? null,
                },
              },
            },
          });
        }
      } else {
        await tx.production_attempts.update({
          where: { id: work.production_attempt_id },
          data: { status: 'COMPLETED' },
        });
        await tx.claims.update({
          where: { id: claimId },
          data: { status: 'READY_FOR_RETURN', updated_at: now },
        });
        await tx.claim_events.create({
          data: {
            claim_id: claimId,
            event_type: 'STATUS_CHANGED',
            from_status: claim.status,
            to_status: 'READY_FOR_RETURN',
            actor_user_id: reviewerId,
            occurred_at: now,
            metadata_json: { qcResultId: requestId },
          },
        });
        await tx.fulfillment_events.createMany({
          data: [
            {
              order_id: work.order_id,
              event_type: 'CLAIM_READY_EMAIL',
              dedupe_key: 'CLAIM_READY_EMAIL:' + claimId,
              payload_json: { claimId },
              due_at: now,
            },
          ],
          skipDuplicates: true,
        });
      }
      await tx.claim_events.create({
        data: {
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: rework ? 'CLAIM_QC_FAILED' : 'CLAIM_QC_PASSED',
          actor_user_id: reviewerId,
          reason: input.notes ?? null,
          occurred_at: new Date(now.getTime() + 1),
          metadata_json: {
            qcResultId: requestId,
            result,
            ...(rework && { disposition: input.disposition ?? 'REWORK' }),
            ...(input.notes && { notes: input.notes }),
            ...(photos.length > 0 && { photos }),
          },
        },
      });
      return { qcResultId: requestId, result, claimStatus };
    });
  }
}
