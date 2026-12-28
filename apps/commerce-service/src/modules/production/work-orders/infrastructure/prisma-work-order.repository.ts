import {
  activeHandoverRecovery,
  HANDOVER_DAMAGE_EXCEPTION,
  readHandoverRecoveryPayload,
} from '../../../fulfillment/handover/infrastructure/handover-recovery-events';
import type { ClaimExecutionContext } from '@app/contracts';
import {
  verifyLaserProfile,
  storedLaserBinding,
} from './laser-route-configuration';
import type {
  MaterialAllocationProof,
  WorkOrderPlanningRoute,
  RecordLaserExecutionRequest,
} from '@app/contracts';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type {
  CertifiedStoneDecision,
  ListManagedWorkOrdersRequest,
  ProductionMaterialAllocation,
  ProductionCorrectiveContext,
  ProductionOrderRing,
  ProductionWorkOrder,
  ProductionWorkStep,
  ProductionWorkType,
} from '@app/contracts';
import { PRODUCTION_INCIDENT_TYPES } from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { queueProductionNotice } from '../../../fulfillment/shared/production-notices/production-notice-events';
import { readStoredQcEvidence } from '../../final-qc/application/final-qc-evidence.use-case';
import {
  markContinuable,
  qcRoundOf,
} from '../application/jeweler-work-readback';
import {
  failedCriteriaOf,
  jewelerWorkState,
} from '../application/jeweler-work-state';
import { isUUID } from 'class-validator';
import {
  matchesIncidentReport,
  matchesIncidentResolution,
  type AssignedWorkOrderRecord,
  type ClaimQcSizes,
  type PackageEngraving,
  type ProductionIncidentRecord,
  type ProductionIncidentTarget,
  type ProductionPreparation,
  type RemakePreparation,
  type ReportIncident,
  type ResolveIncident,
  type StepWork,
  type WorkOrderDetailRecord,
  type WorkOrderRepository,
} from '../application/work-order.repository';
import {
  assertActiveRoute,
  readRequiredSkills,
  readStepMaterials,
  readStoredEngraving,
  resolveProductionSteps,
} from './work-order-snapshots';

const WORK_INCLUDE = {
  production_packages: { include: { design_locks: true } },
  production_attempts: true,
  work_order_steps: { orderBy: { sequence_no: 'asc' as const } },
  /** Set for a claim Work Order (AFTER-010): the claim replaces the Commerce order as the gate. */
  claims: { select: { id: true, status: true } },
} as const;
type WorkRow = Prisma.work_ordersGetPayload<{ include: typeof WORK_INCLUDE }>;
/** J-BE-01/02: what a QC round needs (notes and checklist only reach the assigned detail). */
const QC_ROUND_SELECT = {
  id: true,
  work_order_id: true,
  production_attempt_id: true,
  result: true,
  inspected_at: true,
  disposition: true,
  notes: true,
  checklist_json: true,
} as const satisfies Prisma.qc_resultsSelect;
type QcRoundRow = Prisma.qc_resultsGetPayload<{
  select: typeof QC_ROUND_SELECT;
}>;
export const INCIDENTS = {
  work_order_step_id: { not: null },
  exception_type: { in: [...PRODUCTION_INCIDENT_TYPES] },
} as const satisfies Prisma.production_exceptionsWhereInput;
const OPEN_INCIDENTS = { ...INCIDENTS, status: 'PENDING' };
const SALES_WORK_ORDERS = {
  claim_id: null,
  production_packages: { isNot: null },
} satisfies Prisma.work_ordersWhereInput;
const WORK_DETAIL_INCLUDE = {
  ...WORK_INCLUDE,
  production_exceptions: {
    where: INCIDENTS,
    orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
  },
  work_order_assignments: {
    where: { status: 'ACTIVE' },
    orderBy: [{ assigned_at: 'desc' }, { id: 'asc' }],
    take: 1,
    select: { id: true, jeweler_user_id: true, assigned_at: true },
  },
} as const satisfies Prisma.work_ordersInclude;
type WorkDetailRow = Prisma.work_ordersGetPayload<{
  include: typeof WORK_DETAIL_INCLUDE;
}>;
type WorkIncidentRow = WorkDetailRow['production_exceptions'][number];
type LaserRunRow = Prisma.laser_executionsGetPayload<{
  select: {
    id: true;
    work_order_step_id: true;
    result: true;
    started_at: true;
    completed_at: true;
    measured_depth_mm: true;
    depth_measurement_method: true;
  };
}>;
type PackageRow = WorkRow['production_packages'];

/**
 * J-R01..03: one scope for the jeweler's assigned list and detail. A sales Work Order needs its
 * package CURRENT under an ACTIVE lock; a claim Work Order keeps the original package, which is
 * no longer the current lock. The ACTIVE assignment of the jeweler is checked by the caller.
 */
export const ASSIGNED_WORK_SCOPE = [
  {
    claim_id: null,
    production_packages: {
      is: { status: 'CURRENT', design_locks: { status: 'ACTIVE' } },
    },
  },
  { claim_id: { not: null } },
] satisfies Prisma.work_ordersWhereInput[];

export function workTypeOf(row: {
  claim_id: string | null;
  work_order_no: string;
  production_attempts: { attempt_type: string };
}): ProductionWorkType {
  if (row.claim_id) return 'CLAIM';
  if (row.work_order_no.startsWith(REWORK_NUMBER_PREFIX)) return 'REWORK';
  return row.production_attempts.attempt_type === 'REMAKE' ? 'REMAKE' : 'SALES';
}

/** NONE | FINGERPRINT | SOUNDWAVE as locked in the Production Package (never the live catalog). */
export function lockedPackageType(pkg: {
  laser_svg_asset_key: string | null;
  placement_snapshot_json: Prisma.JsonValue;
}) {
  const raw = pkg.placement_snapshot_json;
  const source =
    pkg.laser_svg_asset_key &&
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw)
      ? raw.sourceType
      : undefined;
  return source === 'FINGERPRINT' || source === 'SOUNDWAVE' ? source : 'NONE';
}

export const REWORK_NUMBER_PREFIX = 'WO-RW-';
export const REMAKE_NUMBER_PREFIX = 'WO-RM-';
const POST_SCRAP_REMAKE = 'POST_SCRAP_REMAKE';
const PRIMARY_WORK_ORDER = { not: { startsWith: REWORK_NUMBER_PREFIX } };

@Injectable()
export class PrismaWorkOrderRepository implements WorkOrderRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  prepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
    engraving?: PackageEngraving,
    expectedRouteVersion?: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProduction(tx, orderId);
      const lock = await tx.design_locks.findFirst({
        where: {
          order_id: orderId,
          status: 'ACTIVE',
          final_confirmation_id: confirmationId,
          design_lock_items: {
            some: {
              ring_item_id: ring.ringItemId,
              ring_item_version_id: ring.ringItemVersionId,
            },
          },
        },
      });
      if (!lock)
        throw new ConflictException(
          'The authorized Production Lock is missing',
        );
      const route = await tx.production_routes.findUnique({
        where: { id: routeId },
      });
      if (!route || route.ring_template_id !== ring.ringTemplateId)
        throw new ConflictException('Route does not match the locked template');
      const previous = await tx.work_orders.findFirst({
        where: {
          order_id: orderId,
          ring_item_id: ring.ringItemId,
          claim_id: null,
          production_attempts: { attempt_type: 'ORIGINAL' },
          work_order_no: PRIMARY_WORK_ORDER,
        },
        include: { work_order_steps: { orderBy: { sequence_no: 'asc' } } },
      });
      if (previous) {
        if (
          previous.production_route_id !== routeId ||
          !previous.production_package_id
        ) {
          throw new ConflictException(
            'This locked ring already has another Work Order',
          );
        }
        return {
          orderId,
          lockId: lock.id,
          packageId: previous.production_package_id,
          attemptId: previous.production_attempt_id,
          existingWorkOrderId: previous.id,
          routeId,
          routeVersion: previous.route_version_no,
          ring,
          steps: previous.work_order_steps.map((step) => ({
            code: step.step_code,
            name: step.step_name,
            sequenceNo: step.sequence_no,
            requiredSkills: readRequiredSkills(
              step.required_skills_snapshot_json,
            ),
          })),
        };
      }
      if (
        expectedRouteVersion !== undefined &&
        route.version_no !== expectedRouteVersion
      ) {
        throw new ConflictException(`ROUTE_CHANGED:${route.version_no}`);
      }
      const now = new Date();
      assertActiveRoute(route, now);
      const steps = resolveProductionSteps(route.steps_json, ring, !!engraving);
      const binding = steps.find(({ laser }) => laser)?.laser;
      const laser =
        binding && engraving
          ? {
              ...binding,
              ...(await verifyLaserProfile(
                tx,
                binding,
                ring.personalizationPackage,
                now,
              )),
              svgChecksum: engraving.svgChecksum,
            }
          : undefined;
      const checksum = createHash('sha256')
        // NONE rings keep the original input so existing checksums stay identical.
        .update(
          JSON.stringify(
            engraving
              ? [lock.lock_hash, ring, engraving.placementHash, laser]
              : [lock.lock_hash, ring],
          ),
        )
        .digest('hex');
      const existing = await tx.production_packages.findFirst({
        where: {
          design_lock_id: lock.id,
          ring_item_id: ring.ringItemId,
          status: 'CURRENT',
        },
      });
      if (
        existing &&
        (existing.file_checksum !== checksum ||
          existing.ring_item_version_id !== ring.ringItemVersionId)
      ) {
        throw new ConflictException(
          'Current Production Package does not match the lock',
        );
      }
      const pkg =
        existing ??
        (await tx.production_packages.create({
          data: {
            package_no: `PP-${randomUUID()}`,
            design_lock_id: lock.id,
            ring_item_id: ring.ringItemId,
            ring_item_version_id: ring.ringItemVersionId,
            template_variant_id: ring.templateVariantId,
            file_checksum: checksum,
            ...(engraving && {
              // laser_dxf_asset_key stays null: no DXF producer exists yet.
              laser_svg_asset_key: engraving.vectorAssetKey,
              laser_process_profile_id: laser?.profileId,
              placement_snapshot_json: {
                sourceType: engraving.sourceType,
                placementHash: engraving.placementHash,
                constraintsHash: engraving.constraintsHash,
                ...(laser && { laser }),
                ...engraving.placementSnapshot,
              },
              mapping_version: engraving.mappingVersion,
            }),
            generated_by_user_id: managerId,
          },
        }));
      const existingAttempt = await tx.production_attempts.findFirst({
        where: {
          ring_item_id: ring.ringItemId,
          claim_id: null,
          attempt_type: 'ORIGINAL',
        },
        orderBy: { attempt_no: 'asc' },
      });
      const attempt =
        existingAttempt ??
        (await tx.production_attempts.create({
          data: {
            ring_item_id: ring.ringItemId,
            attempt_no: 1,
            attempt_type: 'ORIGINAL',
            created_by_user_id: managerId,
          },
        }));
      if (attempt.status !== 'CREATED')
        throw new ConflictException(
          'Original production attempt is not available for planning',
        );
      return {
        orderId,
        lockId: lock.id,
        packageId: pkg.id,
        attemptId: attempt.id,
        routeId,
        routeVersion: route.version_no,
        ring,
        steps,
      };
    });
  }

  async previewPrepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    engraved: boolean,
  ) {
    const lock = await this.prisma.design_locks.findFirst({
      where: {
        order_id: orderId,
        status: 'ACTIVE',
        final_confirmation_id: confirmationId,
        design_lock_items: {
          some: {
            ring_item_id: ring.ringItemId,
            ring_item_version_id: ring.ringItemVersionId,
          },
        },
      },
    });
    if (!lock)
      throw new ConflictException('The authorized Production Lock is missing');
    const route = await this.prisma.production_routes.findUnique({
      where: { id: routeId },
    });
    if (!route || route.ring_template_id !== ring.ringTemplateId)
      throw new ConflictException('Route does not match the locked template');
    const previous = await this.prisma.work_orders.findFirst({
      where: {
        order_id: orderId,
        ring_item_id: ring.ringItemId,
        claim_id: null,
        production_attempts: { attempt_type: 'ORIGINAL' },
        work_order_no: PRIMARY_WORK_ORDER,
      },
      select: { id: true, production_route_id: true, route_version_no: true },
    });
    if (previous) {
      if (previous.production_route_id !== routeId)
        throw new ConflictException(
          'This locked ring already has another Work Order',
        );
      return {
        lockId: lock.id,
        routeVersion: previous.route_version_no,
        steps: [],
        existingWorkOrderId: previous.id,
      };
    }
    assertActiveRoute(route, new Date());
    return {
      lockId: lock.id,
      routeVersion: route.version_no,
      steps: resolveProductionSteps(route.steps_json, ring, engraved),
    };
  }

  prepareClaim(
    context: ClaimExecutionContext,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
  ) {
    const { claimId, orderId, decisionEventId } = context;
    return this.prisma.$transaction(async (tx) => {
      await this.lockProduction(tx, orderId);
      await tx.$queryRaw`SELECT id FROM after_sales.claims WHERE id = ${claimId}::uuid FOR UPDATE`;
      if (!decisionEventId)
        throw new ConflictException('An approved claim decision is required');
      const actual = await tx.claims.findUnique({
        where: { id: claimId },
        select: { status: true, ring_item_id: true, processing_status: true },
      });
      if (
        actual?.status !== 'RESOLUTION_IN_PROGRESS' ||
        actual.ring_item_id !== ring.ringItemId ||
        actual.processing_status !== context.processingStatus
      )
        throw new ConflictException('Claim state changed');
      const source = await tx.work_orders.findFirst({
        where: {
          order_id: orderId,
          ring_item_id: ring.ringItemId,
          claim_id: null,
          status: 'COMPLETED',
          production_packages: {
            is: {
              ring_item_version_id: ring.ringItemVersionId,
              status: 'CURRENT',
              design_locks: { status: 'ACTIVE' },
            },
          },
          qc_results: { some: { qc_type: 'FINAL', result: 'PASS' } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        include: { production_packages: true },
      });
      if (!source?.production_packages)
        throw new ConflictException(
          'Locked production package is missing for the original ring',
        );
      const route = await tx.production_routes.findUnique({
        where: { id: routeId },
      });
      const now = new Date();
      if (
        !route ||
        route.ring_template_id !== ring.ringTemplateId ||
        route.status !== 'ACTIVE' ||
        (route.effective_from && route.effective_from > now) ||
        (route.effective_to && route.effective_to <= now)
      ) {
        throw new ConflictException(
          'An active route for the locked ring template is required',
        );
      }
      const rework = context.decisionCode === 'REWORK_APPROVED';
      const workOrderNo = rework ? 'WO-CLM-RW-' + decisionEventId : undefined;
      const recorded = workOrderNo
        ? await tx.work_orders.findUnique({
            where: { work_order_no: workOrderNo },
            select: { production_attempts: true },
          })
        : undefined;
      const reusable =
        rework && !recorded
          ? await tx.production_attempts.findFirst({
              where: {
                claim_id: claimId,
                ring_item_id: ring.ringItemId,
                status: 'FAILED',
                qc_results: {
                  some: {
                    claim_id: claimId,
                    qc_type: 'AFTER_SALES',
                    result: 'FAIL',
                  },
                },
              },
              orderBy: { attempt_no: 'desc' },
            })
          : undefined;
      if (rework && !recorded && !reusable)
        throw new ConflictException(
          'A failed attempt is required to rework the ring',
        );
      const prior =
        recorded?.production_attempts ??
        reusable ??
        (rework
          ? undefined
          : await tx.production_attempts.findUnique({
              where: { id: decisionEventId },
            }));
      const open = await tx.production_attempts.findFirst({
        where: {
          claim_id: claimId,
          id: { not: prior?.id ?? decisionEventId },
          status: { in: ['CREATED', 'IN_PROGRESS', 'AWAITING_QC'] },
        },
        select: { id: true },
      });
      if (open)
        throw new ConflictException('The claim already has active work');
      if (
        prior &&
        (prior.claim_id !== claimId || prior.ring_item_id !== ring.ringItemId)
      )
        throw new ConflictException('Attempt does not belong to this claim');
      const previous = await tx.production_attempts.findFirst({
        where: { ring_item_id: ring.ringItemId },
        orderBy: { attempt_no: 'desc' },
        select: { id: true, attempt_no: true },
      });
      const attempt =
        prior ??
        (await tx.production_attempts.create({
          data: {
            id: decisionEventId,
            claim_id: claimId,
            ring_item_id: ring.ringItemId,
            attempt_type: 'AFTER_SALES',
            parent_attempt_id: previous?.id ?? source.production_attempt_id,
            attempt_no: (previous?.attempt_no ?? 0) + 1,
            created_by_user_id: managerId,
          },
        }));
      const remake = context.decisionCode === 'REMAKE_APPROVED';
      const usesEngraving = context.serviceCode === 'RE_ENGRAVING' || remake;
      const scopedRing =
        context.requestedSize === undefined
          ? ring
          : {
              ...ring,
              targetSize: context.requestedSize,
              standardSize: ring.targetSize,
            };
      const steps = resolveProductionSteps(
        route.steps_json,
        scopedRing,
        !!source.production_packages.laser_svg_asset_key,
      ).filter((step) => usesEngraving || step.code !== 'LASER_ENGRAVE');
      if (!steps.length)
        throw new ConflictException('The claim route has no executable steps');
      return {
        orderId,
        lockId: source.production_packages.design_lock_id,
        packageId: source.production_packages.id,
        attemptId: attempt.id,
        routeId,
        routeVersion: route.version_no,
        ring: scopedRing,
        steps,
        claimWork: {
          claimId,
          requiresMaterials: remake,
          workOrderNo,
          requestedSize: context.requestedSize,
        },
      };
    });
  }

  async prepareRemake(
    orderId: string,
    confirmationId: string,
    sourceAttemptId: string,
    ring: ProductionOrderRing,
  ): Promise<RemakePreparation> {
    const roots = await this.prisma.work_orders.findMany({
      where: {
        order_id: orderId,
        ring_item_id: ring.ringItemId,
        claim_id: null,
        production_attempt_id: sourceAttemptId,
        work_order_no: PRIMARY_WORK_ORDER,
        production_packages: {
          is: {
            status: 'CURRENT',
            ring_item_id: ring.ringItemId,
            ring_item_version_id: ring.ringItemVersionId,
            template_variant_id: ring.templateVariantId,
            design_locks: {
              status: 'ACTIVE',
              final_confirmation_id: confirmationId,
              design_lock_items: {
                some: {
                  ring_item_id: ring.ringItemId,
                  ring_item_version_id: ring.ringItemVersionId,
                },
              },
            },
          },
        },
      },
      take: 2,
      include: WORK_INCLUDE,
    });
    const [source] = roots;
    const pkg = source?.production_packages;
    if (roots.length !== 1 || source.status !== 'COMPLETED' || !pkg) {
      throw new ConflictException(
        'The locked primary Work Order is required for remake',
      );
    }
    const steps = source.work_order_steps.map((step) => {
      const snapshot = step.step_snapshot_json;
      if (
        step.status !== 'COMPLETED' ||
        step.required_permission_code !==
          (step.step_code === 'LASER_ENGRAVE'
            ? 'LASER_OPERATE'
            : 'PRODUCTION_STEP_EXECUTE') ||
        !snapshot ||
        typeof snapshot !== 'object' ||
        Array.isArray(snapshot)
      )
        throw new ConflictException(
          'The locked production steps are incomplete',
        );
      return {
        code: step.step_code,
        name: step.step_name,
        sequenceNo: step.sequence_no,
        instructions:
          typeof snapshot.instructions === 'string'
            ? snapshot.instructions
            : undefined,
        requiredSkills: readRequiredSkills(step.required_skills_snapshot_json),
      };
    });
    const codes = steps.map((step) => step.code);
    // FP/SW rings keep LASER_ENGRAVE, bound to the same locked package (SVG checksum, profile).
    const personalized =
      ring.personalizationPackage === 'FINGERPRINT' ||
      ring.personalizationPackage === 'SOUNDWAVE';
    const lockedSource = readStoredEngraving(pkg)?.sourceType;
    if (
      codes[0] !== 'PREPARE' ||
      codes.at(-1) !== 'FINISHING' ||
      new Set(codes).size !== codes.length ||
      codes.some(
        (code) =>
          (code.includes('LASER') || code.includes('ENGRAV')) &&
          code !== 'LASER_ENGRAVE',
      ) ||
      codes.includes('LASER_ENGRAVE') !== personalized ||
      lockedSource !==
        (personalized ? ring.personalizationPackage : undefined) ||
      (ring.standardSize !== ring.targetSize && !codes.includes('RESIZE')) ||
      Boolean(ring.gemstones?.length) !== codes.includes('GEMSTONE_SETTING')
    )
      throw new ConflictException(
        'The locked route cannot be used for this remake',
      );
    // The new laser step asks for a new authorization against this binding when it runs.
    const laser = personalized
      ? (await this.requireLockedLaser(this.prisma, pkg)).laser
      : undefined;

    return {
      orderId,
      lockId: pkg.design_lock_id,
      packageId: pkg.id,
      routeId: source.production_route_id,
      routeVersion: source.route_version_no,
      sourceWorkOrderId: source.id,
      ring,
      steps,
      ...(laser &&
        pkg.laser_svg_asset_key && {
          lockedLaserFile: {
            vectorAssetKey: pkg.laser_svg_asset_key,
            svgChecksum: laser.svgChecksum,
          },
        }),
    };
  }

  plan(
    input: ProductionPreparation,
    materials: ProductionMaterialAllocation[],
    managerId: string,
    remakeQcResultId?: string,
    acceptedStones?: CertifiedStoneDecision[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProduction(tx, input.orderId);
      const workOrderNo = remakeQcResultId
        ? REMAKE_NUMBER_PREFIX + remakeQcResultId
        : input.claimWork?.workOrderNo;
      const previous = await tx.work_orders.findFirst({
        where: {
          production_attempt_id: input.attemptId,
          claim_id: input.claimWork?.claimId ?? null,
          work_order_no: workOrderNo ?? PRIMARY_WORK_ORDER,
        },
        include: WORK_INCLUDE,
      });
      if (previous) {
        if (input.workOrderId && previous.id !== input.workOrderId)
          throw new ConflictException('REQUEST_ID_IN_USE');
        if (
          previous.production_route_id !== input.routeId ||
          previous.production_package_id !== input.packageId ||
          previous.production_packages?.design_lock_id !== input.lockId
        )
          throw new ConflictException(
            'Work Order was planned with different inputs',
          );
        return this.response(previous);
      }
      if (
        input.workOrderId &&
        (await tx.work_orders.findUnique({
          where: { id: input.workOrderId },
          select: { id: true },
        }))
      )
        throw new ConflictException('REQUEST_ID_IN_USE');
      const pkg = await tx.production_packages.findFirst({
        where: {
          id: input.packageId,
          status: 'CURRENT',
          design_lock_id: input.lockId,
          design_locks: { status: 'ACTIVE' },
        },
      });
      if (!pkg)
        throw new ConflictException(
          'The Production Package is no longer current',
        );
      const recovery = remakeQcResultId
        ? await this.requirePendingRemake(tx, input, remakeQcResultId)
        : null;
      const materialKinds = ['RING_BLANK', 'GEMSTONE', 'CERTIFIED_GEMSTONE'];
      if (
        (!input.claimWork || input.claimWork.requiresMaterials) &&
        (!materials.length ||
          new Set(materials.map((row) => row.allocationId)).size !==
            materials.length ||
          materials.some((row) => !materialKinds.includes(row.kind)) ||
          !materials.some((row) => row.kind === 'RING_BLANK'))
      ) {
        throw new ConflictException(
          'Work Order material allocation is incomplete',
        );
      }
      if (remakeQcResultId) {
        const blankQuantity = materials
          .filter((row) => row.kind === 'RING_BLANK')
          .reduce((total, row) => total + row.quantity, 0);
        const gemstoneQuantity = materials
          .filter((row) => row.kind === 'GEMSTONE')
          .reduce((total, row) => total + row.quantity, 0);
        const expectedGemstones = (input.ring.gemstones ?? []).reduce(
          (total, gem) => total + (gem.certifiedGemstoneId ? 0 : gem.quantity),
          0,
        );
        if (
          materials.some(
            (row) =>
              (row.kind === 'CERTIFIED_GEMSTONE' &&
                (!recovery || !row.certifiedStone)) ||
              !Number.isInteger(row.quantity) ||
              row.quantity <= 0,
          ) ||
          blankQuantity !== 1 ||
          gemstoneQuantity !== expectedGemstones
        )
          throw new ConflictException(
            'Remake material allocation does not match the locked ring',
          );
      }
      const certifiedRecoveries = materials.flatMap((material) =>
        material.certifiedStone
          ? [
              {
                ...material.certifiedStone,
                allocationId: material.allocationId,
              },
            ]
          : [],
      );
      const ring = {
        targetSize: input.ring.targetSize,
        gemstones: (input.ring.gemstones ?? []).map(
          ({ gemstoneOptionId, certifiedGemstoneId, quantity }) => ({
            gemstoneOptionId,
            ...(certifiedGemstoneId
              ? {
                  certifiedGemstoneId:
                    certifiedRecoveries.find(
                      (proof) => proof.lockedGemstoneId === certifiedGemstoneId,
                    )?.certifiedGemstoneId ?? certifiedGemstoneId,
                }
              : {}),
            quantity,
          }),
        ),
      };
      if (input.claimWork?.workOrderNo) {
        const reset = await tx.production_attempts.updateMany({
          where: {
            id: input.attemptId,
            claim_id: input.claimWork.claimId,
            status: 'FAILED',
          },
          data: { status: 'CREATED', completed_at: null },
        });
        if (reset.count !== 1)
          throw new ConflictException('The rework attempt changed');
      }
      const row = await tx.work_orders.create({
        data: {
          id: input.workOrderId,
          work_order_no: workOrderNo ?? `WO-${randomUUID()}`,
          order_id: input.orderId,
          ring_item_id: input.ring.ringItemId,
          claim_id: input.claimWork?.claimId,
          production_attempt_id: input.attemptId,
          production_package_id: input.packageId,
          production_route_id: input.routeId,
          route_version_no: input.routeVersion,
          created_by_user_id: managerId,
          work_order_steps: {
            create: input.steps.map((step) => ({
              sequence_no: step.sequenceNo,
              step_code: step.code,
              step_name: step.name,
              required_permission_code:
                step.code === 'LASER_ENGRAVE'
                  ? 'LASER_OPERATE'
                  : 'PRODUCTION_STEP_EXECUTE',
              required_skills_snapshot_json: step.requiredSkills.map(
                (skill) => ({ ...skill }),
              ),
              step_snapshot_json: {
                instructions: step.instructions ?? null,
                ...(input.claimWork?.requestedSize !== undefined && {
                  requestedSize: input.claimWork.requestedSize,
                }),
                ring,
                ...(certifiedRecoveries.length ? { certifiedRecoveries } : {}),
                materials: materials
                  .filter((material) =>
                    step.code === 'PREPARE'
                      ? material.kind === 'RING_BLANK'
                      : step.code === 'GEMSTONE_SETTING' &&
                        material.kind !== 'RING_BLANK',
                  )
                  .map(
                    ({
                      allocationId,
                      kind,
                      quantity,
                      certifiedGemstoneId,
                    }) => ({
                      allocationId,
                      kind,
                      quantity,
                      ...(certifiedGemstoneId ? { certifiedGemstoneId } : {}),
                    }),
                  ),
              },
            })),
          },
        },
        include: WORK_INCLUDE,
      });
      if (recovery) {
        const stored: unknown = JSON.parse(recovery.resolution_note ?? 'null');
        if (
          !stored ||
          typeof stored !== 'object' ||
          Array.isArray(stored) ||
          !acceptedStones
        )
          throw new ConflictException(
            'The approved recovery is missing its material selection',
          );
        await tx.production_exceptions.update({
          where: { id: recovery.id },
          data: {
            status: 'RESOLVED',
            resolved_at: new Date(),
            resolution_note: JSON.stringify({ ...stored, acceptedStones }),
          },
        });
      }
      return this.response(row);
    });
  }

  private async requirePendingRemake(
    tx: Prisma.TransactionClient,
    input: ProductionPreparation,
    qcResultId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM production.production_attempts WHERE id = ${input.attemptId}::uuid FOR UPDATE`;
    const latest = await tx.production_attempts.findFirst({
      where: {
        ring_item_id: input.ring.ringItemId,
        claim_id: null,
        attempt_type: { in: ['ORIGINAL', 'REMAKE'] },
      },
      orderBy: { attempt_no: 'desc' },
    });
    const source = await tx.qc_results.findUnique({
      where: { id: qcResultId },
      select: {
        work_order_id: true,
        production_attempt_id: true,
        disposition: true,
        result: true,
        ring_item_id: true,
        qc_type: true,
        claim_id: true,
      },
    });
    if (
      latest?.id !== input.attemptId ||
      latest.attempt_type !== 'REMAKE' ||
      latest.status !== 'CREATED' ||
      !source ||
      source.qc_type !== 'FINAL' ||
      source.claim_id ||
      source.result !== 'FAIL' ||
      source.production_attempt_id !== latest.parent_attempt_id ||
      source.ring_item_id !== input.ring.ringItemId
    )
      throw new ConflictException('Remake is no longer awaiting a Work Order');
    if (source.disposition === 'REMAKE') return null;
    const recovery =
      source.disposition === 'SCRAP' && source.work_order_id
        ? await tx.production_exceptions.findFirst({
            where: {
              exception_type: POST_SCRAP_REMAKE,
              production_attempt_id: source.production_attempt_id,
              work_order_id: source.work_order_id,
              status: 'APPROVED',
            },
            select: { id: true, resolution_note: true },
          })
        : null;
    if (!recovery)
      throw new ConflictException(
        'Remake requires an approved post-scrap decision',
      );
    return recovery;
  }

  async findLaserAssetKey(
    workOrderId: string,
    jewelerId: string,
  ): Promise<string> {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
      },
      select: {
        production_packages: { select: { laser_svg_asset_key: true } },
      },
    });
    if (!work?.production_packages?.laser_svg_asset_key)
      throw new NotFoundException('Locked engraving asset not found');
    return work.production_packages.laser_svg_asset_key;
  }

  async authorizeLaserExecution(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    svgChecksum: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, workOrderId, jewelerId);
      const step = this.requireStep(work, stepId);
      if (step.step_code !== 'LASER_ENGRAVE' || step.status === 'COMPLETED') {
        throw new ConflictException('The laser step is not open');
      }
      await this.step(tx, work, stepId, jewelerId, undefined, true);
      const { pkg, laser } = await this.requireLockedLaser(
        tx,
        work.production_packages,
        svgChecksum,
      );
      const snapshot = this.stepData(step);
      const pending = snapshot.laserAuthorization;
      const now = new Date();
      const existing =
        pending &&
        typeof pending === 'object' &&
        !Array.isArray(pending) &&
        typeof pending.id === 'string' &&
        typeof pending.expiresAt === 'string' &&
        pending.jewelerId === jewelerId &&
        Date.parse(pending.expiresAt) > now.getTime()
          ? { id: pending.id, expiresAt: pending.expiresAt }
          : undefined;
      const authorizationId = existing?.id ?? randomUUID();
      const expiresAt =
        existing?.expiresAt ??
        new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      if (!existing) {
        await tx.work_order_steps.update({
          where: { id: stepId },
          data: {
            step_data_json: {
              ...snapshot,
              laserAuthorization: {
                id: authorizationId,
                jewelerId,
                issuedAt: now.toISOString(),
                expiresAt,
              },
            },
          },
        });
      }
      return {
        authorizationId,
        expiresAt,
        packageId: pkg.id,
        profileId: laser.profileId,
        machineCode: laser.machineCode,
        depthMeasurementRequired: laser.depthMeasurementRequired,
      };
    });
  }

  async recordLaserExecution(
    request: RecordLaserExecutionRequest,
    jewelerId: string,
    svgChecksum: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, request.workOrderId, jewelerId);
      const existing = await tx.laser_executions.findUnique({
        where: { id: request.authorizationId },
        include: { work_order_steps: { select: { work_order_id: true } } },
      });
      const report = {
        requestedResult: request.result,
        evidence: request.evidence ?? null,
        depthMm: request.measuredDepthMm ?? null,
        method: request.depthMeasurementMethod ?? null,
      };
      if (existing) {
        const original = existing.execution_metadata_json;
        if (
          existing.work_order_steps.work_order_id !== work.id ||
          existing.operator_user_id !== jewelerId ||
          (request.machineCode &&
            request.machineCode !== existing.machine_code) ||
          !original ||
          typeof original !== 'object' ||
          Array.isArray(original) ||
          !Object.entries(report).every(
            ([key, value]) => original[key] === value,
          )
        ) {
          // Same authorizationId with a different result: shared retry code.
          throw new ConflictException('REQUEST_ID_IN_USE');
        }
        return {
          executionId: existing.id,
          stepId: existing.work_order_step_id,
          result: existing.result,
          ...(existing.result !== 'SUCCESS' && { exceptionId: existing.id }),
        };
      }

      const step = work.work_order_steps.find((candidate) => {
        const value = this.stepData(candidate).laserAuthorization;
        return (
          value &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          value.id === request.authorizationId
        );
      });
      if (!step || step.step_code !== 'LASER_ENGRAVE')
        throw new ConflictException('Laser authorization not found');
      const { laserAuthorization, ...stepData } = this.stepData(step);
      if (
        !laserAuthorization ||
        typeof laserAuthorization !== 'object' ||
        Array.isArray(laserAuthorization) ||
        laserAuthorization.jewelerId !== jewelerId ||
        typeof laserAuthorization.issuedAt !== 'string' ||
        typeof laserAuthorization.expiresAt !== 'string' ||
        Date.parse(laserAuthorization.expiresAt) <= Date.now()
      ) {
        throw new ConflictException(
          'Laser authorization expired or belongs to another operator',
        );
      }
      await this.step(tx, work, step.id, jewelerId, undefined, true);
      const { pkg, laser } = await this.requireLockedLaser(
        tx,
        work.production_packages,
        svgChecksum,
      );
      if (request.machineCode && request.machineCode !== laser.machineCode)
        throw new ConflictException(
          'Laser machine does not match the production package',
        );
      const depth = request.measuredDepthMm;
      if (
        request.result === 'SUCCESS' &&
        laser.depthMeasurementRequired &&
        depth === undefined
      ) {
        throw new BadRequestException(
          'The approved procedure requires a depth measurement',
        );
      }
      const outsideTolerance =
        depth !== undefined &&
        (depth > laser.maximumSafeDepthMm ||
          new Prisma.Decimal(depth)
            .minus(laser.expectedDepthMm)
            .abs()
            .gt(laser.depthToleranceMm));
      const result =
        outsideTolerance && request.result === 'SUCCESS'
          ? 'FAILED'
          : request.result;
      const now = new Date();
      await tx.laser_executions.create({
        data: {
          id: request.authorizationId,
          work_order_step_id: step.id,
          ring_item_id: work.ring_item_id,
          production_package_id: pkg.id,
          operator_user_id: jewelerId,
          machine_code: laser.machineCode,
          laser_process_profile_id: laser.profileId,
          file_checksum: svgChecksum,
          measured_depth_mm: depth,
          depth_measurement_method: request.depthMeasurementMethod,
          started_at: new Date(laserAuthorization.issuedAt),
          completed_at: now,
          result,
          error_note:
            result !== 'SUCCESS'
              ? outsideTolerance
                ? 'Measured depth outside approved limits'
                : request.evidence
              : undefined,
          execution_metadata_json: report,
        },
      });
      if (result === 'SUCCESS') {
        await tx.work_order_steps.update({
          where: { id: step.id },
          data: {
            status: 'COMPLETED',
            started_at: new Date(laserAuthorization.issuedAt),
            completed_at: now,
            performed_by_user_id: jewelerId,
            result: 'SUCCESS',
            note: request.evidence,
            step_data_json: {
              ...stepData,
              laserExecutionId: request.authorizationId,
            },
          },
        });
        return {
          executionId: request.authorizationId,
          stepId: step.id,
          result,
        };
      }
      await tx.production_exceptions.create({
        data: {
          id: request.authorizationId,
          work_order_id: work.id,
          work_order_step_id: step.id,
          production_attempt_id: work.production_attempt_id,
          exception_type: outsideTolerance ? 'TOLERANCE_FAIL' : 'OTHER',
          reason: outsideTolerance
            ? 'Laser measurement is outside the approved limits'
            : (request.evidence ?? 'Laser execution did not complete'),
          requested_by_user_id: jewelerId,
          status: 'PENDING',
        },
      });
      await tx.work_order_steps.update({
        where: { id: step.id },
        data: { step_data_json: stepData },
      });
      return {
        executionId: request.authorizationId,
        stepId: step.id,
        result,
        exceptionId: request.authorizationId,
      };
    });
  }

  /** Without `svgChecksum` the file itself is not compared (the caller checks it). */
  private async requireLockedLaser(
    tx: Prisma.TransactionClient,
    pkg: PackageRow,
    svgChecksum?: string,
  ) {
    if (!pkg?.laser_svg_asset_key || !pkg.laser_process_profile_id)
      throw new ConflictException(
        'The locked package has no approved laser configuration',
      );
    const snapshot = pkg.placement_snapshot_json;
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      typeof snapshot.sourceType !== 'string'
    ) {
      throw new ConflictException(
        'The locked engraving snapshot is unavailable',
      );
    }
    const laser = storedLaserBinding(snapshot.laser);
    if (
      (svgChecksum !== undefined && laser.svgChecksum !== svgChecksum) ||
      laser.profileId !== pkg.laser_process_profile_id ||
      laser.templateVariantId !== pkg.template_variant_id
    )
      throw new ConflictException(
        'Laser file or profile has changed since the production lock',
      );
    const current = await verifyLaserProfile(
      tx,
      laser,
      snapshot.sourceType,
      new Date(),
    );
    if (
      current.profileVersion !== laser.profileVersion ||
      current.expectedDepthMm !== laser.expectedDepthMm ||
      current.depthToleranceMm !== laser.depthToleranceMm
    ) {
      throw new ConflictException('The approved laser profile has changed');
    }
    return { pkg, laser };
  }

  async listPlanningRoutes(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
  ) {
    const lock = await this.prisma.design_locks.findFirst({
      where: {
        order_id: orderId,
        status: 'ACTIVE',
        final_confirmation_id: confirmationId,
        design_lock_items: {
          some: {
            ring_item_id: ring.ringItemId,
            ring_item_version_id: ring.ringItemVersionId,
          },
        },
      },
      select: { id: true },
    });
    if (!lock)
      throw new ConflictException('The authorized Production Lock is missing');
    const now = new Date();
    const [routes, skills] = await Promise.all([
      this.prisma.production_routes.findMany({
        where: {
          ring_template_id: ring.ringTemplateId,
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
        const needsLaser = ['FINGERPRINT', 'SOUNDWAVE'].includes(
          ring.personalizationPackage ?? '',
        );
        const steps = resolveProductionSteps(row.steps_json, ring, needsLaser);
        const laser = steps.find((step) => step.laser)?.laser;
        if (laser) {
          await verifyLaserProfile(
            this.prisma,
            laser,
            ring.personalizationPackage,
            now,
          );
        }
        const required = steps.flatMap((step) => step.requiredSkills);
        result.push({
          routeId: row.id,
          routeCode: row.route_code,
          name: row.name,
          version: row.version_no,
          steps: steps.map(
            ({ code, name, sequenceNo, requiredSkills, laser }) => ({
              code,
              name,
              sequenceNo,
              requiredSkills,
              depthMeasurementRequired: laser?.depthMeasurementRequired,
            }),
          ),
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
    return result;
  }

  async getMaterialAllocationProof(
    attemptId: string,
  ): Promise<MaterialAllocationProof> {
    const [proof] = await this.prisma.$queryRaw<MaterialAllocationProof[]>`
      SELECT w.order_id AS "orderId", w.ring_item_id AS "ringItemId",
        p.ring_item_version_id AS "ringItemVersionId", l.id AS "lockId",
        l.final_confirmation_id AS "finalConfirmationId", a.id AS "attemptId",
        (a.status = 'CREATED' AND w.status IN ('PLANNED', 'ASSIGNED')) AS "openForAllocation"
      FROM production.production_attempts a
      JOIN production.work_orders w ON w.production_attempt_id = a.id AND w.ring_item_id = a.ring_item_id
      JOIN production.production_packages p ON p.id = w.production_package_id AND p.ring_item_id = w.ring_item_id
      JOIN production.design_locks l ON l.id = p.design_lock_id AND l.order_id = w.order_id
      JOIN production.design_lock_items i ON i.design_lock_id = l.id AND i.ring_item_id = w.ring_item_id
        AND i.ring_item_version_id = p.ring_item_version_id
      WHERE a.id = ${attemptId}::uuid AND a.claim_id IS NULL AND w.claim_id IS NULL
        AND ((a.status = 'CREATED' AND w.status IN ('PLANNED', 'ASSIGNED'))
          OR (a.status = 'IN_PROGRESS' AND w.status = 'IN_PROGRESS'))
        AND l.status = 'ACTIVE' AND p.status = 'CURRENT'
        AND NOT EXISTS (
          SELECT 1 FROM production.production_attempts newer
          WHERE newer.ring_item_id = a.ring_item_id AND newer.claim_id IS NULL AND newer.attempt_no > a.attempt_no
        )
      ORDER BY w.created_at DESC, w.id DESC LIMIT 1
    `;
    if (!proof)
      throw new ConflictException(
        'Production attempt is not open for material allocation',
      );
    return proof;
  }

  assign(
    workOrderId: string,
    jewelerId: string,
    managerId: string,
    reason: string | undefined,
    expectedAssignment: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, workOrderId);
      if (!['PLANNED', 'ASSIGNED'].includes(work.status))
        throw new ConflictException('Work Order is not open for assignment');
      const required = work.work_order_steps.flatMap((step) =>
        readRequiredSkills(step.required_skills_snapshot_json),
      );
      const skills = await this.requireSkills(tx, jewelerId, work);
      const active = await tx.work_order_assignments.findFirst({
        where: { work_order_id: work.id, status: 'ACTIVE' },
      });
      if ((active?.id ?? null) !== expectedAssignment) {
        throw new ConflictException('Work Order assignment changed');
      }
      if (active?.jeweler_user_id === jewelerId)
        return this.assignment(active.id, active.assigned_at);
      if (active) {
        if (!reason)
          throw new ConflictException(
            'A reason is required to reassign a Work Order',
          );
        await tx.work_order_assignments.update({
          where: { id: active.id },
          data: {
            status: 'ENDED',
            unassigned_at: new Date(),
            unassigned_by_user_id: managerId,
            unassigned_reason: reason,
          },
        });
      }
      const placed = await tx.work_order_assignments.create({
        data: {
          work_order_id: work.id,
          jeweler_user_id: jewelerId,
          assigned_by_user_id: managerId,
          required_skill_snapshot_json: required.map((skill) => ({ ...skill })),
          jeweler_skill_snapshot_json: skills.map((skill) => ({
            skillCode: skill.skill_code,
            level: skill.level,
          })),
        },
      });
      await tx.work_orders.update({
        where: { id: work.id },
        data: { status: 'ASSIGNED' },
      });
      // Inbox notice to the newly assigned jeweler, committed with the assignment (phase 5).
      await queueProductionNotice(tx, {
        type: 'WORK_ORDER_ASSIGNED',
        orderId: work.order_id,
        dedupeKey: `WORK_ORDER_ASSIGNED:${placed.id}`,
        jewelerUserId: jewelerId,
        workOrderId: work.id,
        workOrderNo: work.work_order_no,
      });
      return this.assignment(placed.id, placed.assigned_at);
    });
  }

  /** After Commerce moved the order to IN_PRODUCTION: one customer notice per order. */
  async recordOrderInProduction(orderId: string): Promise<void> {
    await queueProductionNotice(this.prisma, {
      type: 'ORDER_IN_PRODUCTION',
      orderId,
      dedupeKey: `ORDER_IN_PRODUCTION:${orderId}`,
    });
  }

  async list(
    jewelerId: string,
    status: string | undefined,
    page: number,
    limit: number,
  ) {
    // Read from the jeweler's current assignments so the page is ordered by assignment time.
    const where = {
      jeweler_user_id: jewelerId,
      status: 'ACTIVE',
      work_orders: { is: { status, OR: ASSIGNED_WORK_SCOPE } },
    } satisfies Prisma.work_order_assignmentsWhereInput;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.work_order_assignments.findMany({
        where,
        select: {
          id: true,
          assigned_at: true,
          work_orders: { include: WORK_INCLUDE },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ assigned_at: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.work_order_assignments.count({ where }),
    ]);
    const services = await this.claimServiceCodes(
      rows.map((row) => row.work_orders),
    );
    const works = rows.map((row) => row.work_orders);
    const completedAttempts = [
      ...new Set(
        works
          .filter((work) => work.completed_at)
          .map((work) => work.production_attempt_id),
      ),
    ];
    // J-BE-01: open incidents and QC results for the whole page in two reads (no N+1).
    const [openIncidents, qcRows] = await Promise.all([
      this.prisma.production_exceptions.findMany({
        where: {
          ...OPEN_INCIDENTS,
          work_order_id: { in: works.map((work) => work.id) },
        },
        select: { work_order_id: true, work_order_step_id: true },
      }),
      this.prisma.qc_results.findMany({
        where: { production_attempt_id: { in: completedAttempts } },
        orderBy: [{ inspected_at: 'asc' }, { id: 'asc' }],
        select: QC_ROUND_SELECT,
      }),
    ]);
    return {
      items: rows.map((row) => {
        const work = row.work_orders;
        const base = this.response(work);
        const pending = openIncidents.filter(
          (incident) => incident.work_order_id === work.id,
        );
        return {
          ...base,
          ...this.assignedFacts(work, row, services),
          ...this.workSummary(
            work,
            base,
            pending.flatMap(({ work_order_step_id }) =>
              work_order_step_id ? [work_order_step_id] : [],
            ),
            qcRows.filter(
              (qc) => qc.production_attempt_id === work.production_attempt_id,
            ),
            false,
          ),
        };
      }),
      total,
      page,
      limit,
    };
  }

  /**
   * J-BE-01/02: completion, QC round (with the Manager's disposition), open incidents and the
   * state the app groups by. `withQcDetail` adds the reviewer's notes and failed criteria.
   */
  private workSummary(
    work: WorkRow,
    base: Pick<ProductionWorkOrder, 'startedAt' | 'currentStep'>,
    pendingStepIds: readonly string[],
    qcRows: readonly QcRoundRow[],
    withQcDetail: boolean,
  ) {
    const completedAt = work.completed_at?.toISOString();
    const round = qcRoundOf(
      {
        workOrderId: work.id,
        attemptId: work.production_attempt_id,
        attemptNo: work.production_attempts.attempt_no,
        attemptStatus: work.production_attempts.status,
        completedAt,
      },
      qcRows.map((row) => ({
        id: row.id,
        workOrderId: row.work_order_id ?? undefined,
        result: row.result,
        inspectedAt: row.inspected_at.toISOString(),
      })),
    );
    const judged = round?.qcResultId
      ? qcRows.find((row) => row.id === round.qcResultId)
      : undefined;
    const failed = judged ? failedCriteriaOf(judged.checklist_json) : [];
    const qcRound = round && {
      ...round,
      ...(judged?.disposition && { disposition: judged.disposition }),
      ...(withQcDetail && judged?.notes && { notes: judged.notes }),
      ...(withQcDetail && failed.length && { failedCriteria: failed }),
    };
    const blocked = new Set(pendingStepIds);
    const state = jewelerWorkState({
      status: work.status,
      startedAt: base.startedAt,
      completedAt,
      pendingIncidentCount: pendingStepIds.length,
      qcRound,
    });
    return {
      ...(completedAt && { completedAt }),
      ...(qcRound && { qcRound }),
      pendingIncidentCount: pendingStepIds.length,
      ...state,
      ...(base.currentStep &&
        blocked.has(base.currentStep.stepId) && {
          currentStep: { ...base.currentStep, blockedByIncident: true },
        }),
    };
  }

  async get(
    workOrderId: string,
    jewelerId: string,
  ): Promise<AssignedWorkOrderRecord> {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
        OR: ASSIGNED_WORK_SCOPE,
      },
      // J-05c: open and resolved incidents alike (WORK_DETAIL_INCLUDE keeps every status).
      include: {
        ...WORK_DETAIL_INCLUDE,
        claims: { select: { id: true, status: true, claim_type: true } },
        work_order_assignments: {
          ...WORK_DETAIL_INCLUDE.work_order_assignments,
          where: { status: 'ACTIVE', jeweler_user_id: jewelerId },
        },
      },
    });
    const assignment = work?.work_order_assignments[0];
    // Out of scope and unknown answer the same way, so the reply never reveals existence.
    if (!work || !assignment)
      throw new NotFoundException('Assigned Work Order not found');
    const pkg = work.production_packages;
    // J-02: a Work Order without its Production Package cannot be read back.
    if (!pkg) throw new ConflictException('ORIGINAL_PACKAGE_MISSING');
    const services = await this.claimServiceCodes([work]);
    const qcResults = work.completed_at
      ? await this.prisma.qc_results.findMany({
          where: { production_attempt_id: work.production_attempt_id },
          orderBy: [{ inspected_at: 'asc' }, { id: 'asc' }],
          select: QC_ROUND_SELECT,
        })
      : [];
    const correctiveContext = await this.correctiveContext(work);
    const laserStepIds = work.work_order_steps
      .filter((step) => step.step_code === 'LASER_ENGRAVE')
      .map((step) => step.id);
    const laserRuns = laserStepIds.length
      ? await this.prisma.laser_executions.findMany({
          where: { work_order_step_id: { in: laserStepIds } },
          orderBy: [
            { started_at: 'asc' },
            { created_at: 'asc' },
            { id: 'asc' },
          ],
          select: {
            id: true,
            work_order_step_id: true,
            result: true,
            started_at: true,
            completed_at: true,
            measured_depth_mm: true,
            depth_measurement_method: true,
          },
        })
      : [];
    const detail = this.detail(work, false);
    const summary = this.workSummary(
      work,
      detail,
      work.production_exceptions.flatMap((row) =>
        row.status === 'PENDING' && row.work_order_step_id
          ? [row.work_order_step_id]
          : [],
      ),
      qcResults,
      true,
    );
    // J-BE-08: stored photos of the judged round and of the corrective source QC.
    const judged = summary.qcRound?.qcResultId
      ? qcResults.find((row) => row.id === summary.qcRound?.qcResultId)
      : undefined;
    const source =
      correctiveContext?.sourceType === 'QC' &&
      correctiveContext.sourceQcResultId
        ? await this.prisma.qc_results.findUnique({
            where: { id: correctiveContext.sourceQcResultId },
            select: { checklist_json: true },
          })
        : null;
    const roundEvidence = judged
      ? readStoredQcEvidence(judged.checklist_json)
      : [];
    const sourceEvidence = source
      ? readStoredQcEvidence(source.checklist_json)
      : [];
    return {
      ...detail,
      steps: detail.steps?.map((step) =>
        this.assignedStepReadback(work, step, jewelerId, laserRuns),
      ),
      ...this.assignedFacts(work, assignment, services),
      ...summary,
      ...((roundEvidence.length || sourceEvidence.length) && {
        qcEvidence: {
          ...(roundEvidence.length && { round: roundEvidence }),
          ...(sourceEvidence.length && { source: sourceEvidence }),
        },
      }),
      ...(correctiveContext && { correctiveContext }),
      // J-02: sales, REWORK and REMAKE use the order's locked package; a claim Work Order was
      // planned on the package of the ring's latest completed attempt.
      originalPackage: {
        packageId: pkg.id,
        packageVersion: pkg.package_version,
        ringItemVersionId: pkg.ring_item_version_id,
        lockId: pkg.design_lock_id,
        source: work.claim_id ? 'LATEST_COMPLETED_ATTEMPT' : 'LOCK',
        personalizationPackage: lockedPackageType(pkg),
      },
      ...(work.claims && {
        claimType: work.claims.claim_type,
        claimQcSizes: claimQcSizesOf(work.id, qcResults),
      }),
    };
  }

  /**
   * J-BE-02 / J-BE-10: why a REWORK or REMAKE Work Order exists and the Manager's instruction.
   * The number suffix is the QC result it answers (sourceType QC; a post-SCRAP REMAKE uses the
   * scrap exception, whose id is the QC result id) or, for a REWORK decided on a handover
   * recovery, the HANDOVER_DAMAGE_EXCEPTION incident (sourceType HANDOVER_INCIDENT, after a QC
   * PASS: never shown as a QC FAIL). Neither found: sourceType UNKNOWN without ids.
   */
  private async correctiveContext(
    work: WorkRow,
  ): Promise<ProductionCorrectiveContext | undefined> {
    const kind = work.work_order_no.startsWith(REWORK_NUMBER_PREFIX)
      ? 'REWORK'
      : work.work_order_no.startsWith(REMAKE_NUMBER_PREFIX)
        ? 'REMAKE'
        : undefined;
    if (!kind) return undefined;
    const sourceId = work.work_order_no.slice(
      (kind === 'REWORK' ? REWORK_NUMBER_PREFIX : REMAKE_NUMBER_PREFIX).length,
    );
    if (!isUUID(sourceId)) return undefined;
    const source = await this.prisma.qc_results.findUnique({
      where: { id: sourceId },
      select: {
        result: true,
        inspected_at: true,
        notes: true,
        checklist_json: true,
      },
    });
    const incident = source
      ? null
      : await this.prisma.production_exceptions.findFirst({
          where: { id: sourceId, exception_type: HANDOVER_DAMAGE_EXCEPTION },
          select: { id: true, reason: true, created_at: true },
        });
    const failed = source ? failedCriteriaOf(source.checklist_json) : [];
    const context: ProductionCorrectiveContext = source
      ? {
          kind,
          sourceType: 'QC',
          sourceQcResultId: sourceId,
          sourceResult: source.result,
          sourceInspectedAt: source.inspected_at.toISOString(),
          ...(source.notes && { sourceNotes: source.notes }),
          ...(failed.length && { sourceFailedCriteria: failed }),
        }
      : incident
        ? {
            kind,
            sourceType: 'HANDOVER_INCIDENT',
            sourceIncidentId: incident.id,
            ...(incident.reason && { sourceIncidentReason: incident.reason }),
            sourceIncidentOccurredAt: incident.created_at.toISOString(),
          }
        : { kind, sourceType: 'UNKNOWN' };
    if (kind === 'REMAKE') {
      const reason = work.production_attempts.reason;
      return reason ? { ...context, reason } : context;
    }
    const first = work.work_order_steps[0];
    const snapshot = first?.step_snapshot_json;
    const rework =
      snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
        ? snapshot.rework
        : undefined;
    const instruction =
      rework && typeof rework === 'object' && !Array.isArray(rework)
        ? rework
        : {};
    return {
      ...context,
      ...(typeof instruction.reason === 'string' && {
        reason: instruction.reason,
      }),
      ...(typeof instruction.evidenceNote === 'string' && {
        evidenceNote: instruction.evidenceNote,
      }),
      ...(first && { reworkStepName: first.step_name }),
    };
  }

  /**
   * M7 R4: what a jeweler's step completion and laser commands wrote, so the app can read
   * the result back after a lost response. `completedByUserId` and the laser authorization
   * are shown only when they belong to the signed-in jeweler.
   */
  private assignedStepReadback(
    work: WorkRow,
    step: ProductionWorkStep,
    jewelerId: string,
    laserRuns: LaserRunRow[],
  ): ProductionWorkStep {
    const row = work.work_order_steps.find((item) => item.id === step.stepId);
    if (!row) return step;
    const readback: ProductionWorkStep = {
      ...step,
      ...(row.completed_at && { completedAt: row.completed_at.toISOString() }),
      ...(row.result && { result: row.result }),
      ...(row.note && { note: row.note }),
      ...(row.performed_by_user_id === jewelerId && {
        completedByUserId: row.performed_by_user_id,
      }),
    };
    if (row.step_code !== 'LASER_ENGRAVE') return readback;
    const pending = this.stepData(row).laserAuthorization;
    const activeAuthorization =
      row.status !== 'COMPLETED' &&
      pending &&
      typeof pending === 'object' &&
      !Array.isArray(pending) &&
      typeof pending.id === 'string' &&
      typeof pending.expiresAt === 'string' &&
      pending.jewelerId === jewelerId &&
      Date.parse(pending.expiresAt) > Date.now()
        ? { authorizationId: pending.id, expiresAt: pending.expiresAt }
        : undefined;
    return {
      ...readback,
      laser: {
        ...(activeAuthorization && { activeAuthorization }),
        executions: laserRuns
          .filter((run) => run.work_order_step_id === row.id)
          .map((run) => ({
            executionId: run.id,
            result: run.result,
            executedAt: (run.completed_at ?? run.started_at).toISOString(),
            ...(run.measured_depth_mm !== null && {
              measuredDepthMm: run.measured_depth_mm.toNumber(),
            }),
            ...(run.depth_measurement_method && {
              depthMeasurementMethod: run.depth_measurement_method,
            }),
          })),
      },
    };
  }

  /** Approved service code of each claim Work Order, keyed by its attempt (= decision event). */
  private claimServiceCodes(
    rows: { claim_id: string | null; production_attempt_id: string }[],
  ) {
    return claimServiceCodesOf(this.prisma, rows);
  }

  private assignedFacts(
    work: { claim_id: string | null; production_attempt_id: string },
    assignment: { id: string; assigned_at: Date },
    services: Map<string, string>,
  ) {
    const claimServiceCode = work.claim_id
      ? services.get(work.production_attempt_id)
      : undefined;
    return {
      assignmentId: assignment.id,
      assignedAt: assignment.assigned_at.toISOString(),
      ...(claimServiceCode && { claimServiceCode }),
    };
  }

  async listManaged(filters: Omit<ListManagedWorkOrdersRequest, 'actor'>) {
    const { status, jewelerId, hasOpenIncident, page, limit } = filters;
    const where: Prisma.work_ordersWhereInput = {
      status,
      order_id: filters.orderId,
      ring_item_id: filters.ringItemId,
      production_attempt_id: filters.productionAttemptId,
      work_order_assignments: jewelerId
        ? { some: { status: 'ACTIVE', jeweler_user_id: jewelerId } }
        : undefined,
      production_exceptions:
        hasOpenIncident === undefined
          ? undefined
          : hasOpenIncident
            ? { some: OPEN_INCIDENTS }
            : { none: OPEN_INCIDENTS },
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.work_orders.findMany({
          where,
          select: {
            id: true,
            work_order_no: true,
            order_id: true,
            claim_id: true,
            ring_item_id: true,
            production_attempt_id: true,
            status: true,
            created_at: true,
            work_order_assignments: WORK_DETAIL_INCLUDE.work_order_assignments,
            _count: {
              select: { production_exceptions: { where: OPEN_INCIDENTS } },
            },
          },
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        }),
        this.prisma.work_orders.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map((row) => ({
        workOrderId: row.id,
        workOrderNo: row.work_order_no,
        orderId: row.order_id,
        claimId: row.claim_id ?? undefined,
        ringItemId: row.ring_item_id,
        attemptId: row.production_attempt_id,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        jewelerId: row.work_order_assignments[0]?.jeweler_user_id,
        activeAssignmentId: row.work_order_assignments[0]?.id,
        openIncidentCount: row._count.production_exceptions,
      })),
      page,
      limit,
      total,
    };
  }

  async getManaged(workOrderId: string) {
    const order = await this.prisma.work_orders.findFirst({
      where: { id: workOrderId },
      include: WORK_DETAIL_INCLUDE,
    });
    if (!order) throw new NotFoundException('Work Order not found');
    return this.detail(order, true);
  }

  async getIncidentTarget(workOrderId: string, jewelerId?: string) {
    const order = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        ...SALES_WORK_ORDERS,
        work_order_assignments: jewelerId
          ? { some: { jeweler_user_id: jewelerId, status: 'ACTIVE' } }
          : undefined,
      },
      select: {
        order_id: true,
        ring_item_id: true,
        production_packages: {
          select: {
            ring_item_version_id: true,
            design_locks: { select: { final_confirmation_id: true } },
          },
        },
      },
    });
    if (!order?.production_packages) {
      throw new NotFoundException('Work Order not found');
    }
    return {
      orderId: order.order_id,
      ringItemId: order.ring_item_id,
      ringItemVersionId: order.production_packages.ring_item_version_id,
      finalConfirmationId:
        order.production_packages.design_locks.final_confirmation_id,
    };
  }

  async findIncident(exceptionId: string) {
    const row = await this.prisma.production_exceptions.findFirst({
      where: {
        id: exceptionId,
        ...INCIDENTS,
        work_orders: { is: SALES_WORK_ORDERS },
      },
    });
    return row ? this.incidentRecord(row) : null;
  }

  reportIncident(input: ReportIncident, target: ProductionIncidentTarget) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(
        tx,
        input.workOrderId,
        input.jewelerId,
        false,
      );
      const existing = await tx.production_exceptions.findUnique({
        where: { id: input.requestId },
      });
      if (existing) {
        if (
          !PRODUCTION_INCIDENT_TYPES.some(
            (type) => type === existing.exception_type,
          ) ||
          !matchesIncidentReport(this.incidentRecord(existing), input)
        ) {
          throw new ConflictException('REQUEST_ID_IN_USE');
        }
        return this.incidentRecord(existing);
      }

      const step = this.assertIncidentStep(work, input.stepId, target);
      await this.requireNoOpenIncident(tx, work.id, step.id);
      const { count } = await tx.production_exceptions.createMany({
        skipDuplicates: true,
        data: {
          id: input.requestId,
          work_order_id: work.id,
          work_order_step_id: step.id,
          production_attempt_id: work.production_attempt_id,
          exception_type: input.exceptionType,
          reason: input.evidence,
          requested_by_user_id: input.jewelerId,
          status: 'PENDING',
        },
      });
      if (count !== 1) {
        throw new ConflictException('REQUEST_ID_IN_USE');
      }
      const incident = await tx.production_exceptions.findUniqueOrThrow({
        where: { id: input.requestId },
      });
      return this.incidentRecord(incident);
    });
  }

  resolveIncident(input: ResolveIncident, target: ProductionIncidentTarget) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, input.workOrderId, undefined, false);
      const row = await tx.production_exceptions.findFirst({
        where: {
          id: input.exceptionId,
          work_order_id: work.id,
          production_attempt_id: work.production_attempt_id,
          ...INCIDENTS,
        },
      });
      if (!row?.work_order_step_id) {
        throw new NotFoundException('Production incident not found');
      }
      if (row.requested_by_user_id === input.managerId) {
        throw new ForbiddenException(
          'A second person must resolve the incident',
        );
      }
      const existing = this.incidentRecord(row);
      if (
        row.status === 'RESOLVED' &&
        matchesIncidentResolution(existing, input)
      ) {
        return existing;
      }
      if (row.status !== 'PENDING') {
        throw new ConflictException(
          'The production incident is no longer open',
        );
      }
      this.assertIncidentStep(work, row.work_order_step_id, target);
      const now = new Date();
      const resolved = await tx.production_exceptions.update({
        where: { id: row.id },
        data: {
          status: 'RESOLVED',
          reviewed_by_user_id: input.managerId,
          reviewed_at: now,
          resolution_note: input.reason,
          resolved_at: now,
        },
      });
      // J-BE-07: tell the jeweler who holds the Work Order now (inbox only, same transaction).
      const assignment = await tx.work_order_assignments.findFirst({
        where: { work_order_id: work.id, status: 'ACTIVE' },
        select: { jeweler_user_id: true },
      });
      if (assignment)
        await queueProductionNotice(tx, {
          type: 'PRODUCTION_INCIDENT_RESOLVED',
          orderId: work.order_id,
          dedupeKey: `PRODUCTION_INCIDENT_RESOLVED:${row.id}`,
          jewelerUserId: assignment.jeweler_user_id,
          workOrderId: work.id,
          workOrderNo: work.work_order_no,
        });
      return this.incidentRecord(resolved);
    });
  }

  private assertIncidentStep(
    work: WorkRow,
    stepId: string,
    target: ProductionIncidentTarget,
  ) {
    const step = this.requireStep(work, stepId);
    const pkg = work.production_packages;
    if (
      work.status !== 'IN_PROGRESS' ||
      work.production_attempts.status !== 'IN_PROGRESS' ||
      work.order_id !== target.orderId ||
      work.ring_item_id !== target.ringItemId ||
      pkg?.status !== 'CURRENT' ||
      pkg.design_locks.status !== 'ACTIVE' ||
      pkg.design_locks.final_confirmation_id !== target.finalConfirmationId ||
      pkg.ring_item_version_id !== target.ringItemVersionId ||
      step.status !== 'PENDING' ||
      work.work_order_steps.find((item) => item.status !== 'COMPLETED')?.id !==
        step.id ||
      this.completionIntent(step)
    ) {
      throw new ConflictException(
        'The production step cannot accept this incident action',
      );
    }
    return step;
  }

  private incidentRecord(row: WorkIncidentRow): ProductionIncidentRecord {
    if (!row.work_order_step_id) {
      throw new ConflictException('Production incident has no step');
    }
    return {
      exceptionId: row.id,
      workOrderId: row.work_order_id,
      stepId: row.work_order_step_id,
      exceptionType: row.exception_type,
      evidence: row.reason,
      status: row.status,
      reportedBy: row.requested_by_user_id,
      reviewedBy: row.reviewed_by_user_id ?? undefined,
      createdAt: row.created_at.toISOString(),
      resolution: row.resolution_note ?? undefined,
      resolvedAt: row.resolved_at?.toISOString(),
    };
  }

  private detail(work: WorkDetailRow, managed: boolean): WorkOrderDetailRecord {
    const detail: Omit<ProductionWorkOrder, 'engraving'> = this.response(work);
    const engraving = readStoredEngraving(work.production_packages);
    const incidents = work.production_exceptions.map((row) => {
      const incident = this.incidentRecord(row);
      const {
        workOrderId: _workOrderId,
        reportedBy,
        reviewedBy,
        ...visible
      } = incident;
      return managed ? { ...visible, reportedBy, reviewedBy } : visible;
    });
    const open = new Map(
      incidents
        .filter(({ status }) => status === 'PENDING')
        .map(({ stepId, exceptionId }) => [stepId, exceptionId]),
    );
    return {
      ...detail,
      steps: detail.steps?.map((step) => {
        const incidentId = open.get(step.stepId);
        return {
          ...(incidentId
            ? { ...step, blockedByIncident: true, activeIncidentId: incidentId }
            : step),
          ...this.pendingCompletion(work, step.stepId, managed),
        };
      }),
      incidents: markContinuable(incidents),
      ...(engraving && { engraving }),
      ...(managed && {
        packageVersion: work.production_packages?.package_version,
        routeId: work.production_route_id,
        routeVersion: work.route_version_no,
        jewelerId: work.work_order_assignments[0]?.jeweler_user_id,
        activeAssignmentId: work.work_order_assignments[0]?.id,
      }),
    };
  }

  async findCorrectionStartTarget(workOrderId: string, jewelerId: string) {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        claim_id: null,
        OR: [
          { work_order_no: { startsWith: REWORK_NUMBER_PREFIX } },
          { production_attempts: { attempt_type: 'REMAKE' } },
        ],
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
        production_packages: {
          is: { status: 'CURRENT', design_locks: { status: 'ACTIVE' } },
        },
      },
      select: {
        order_id: true,
        ring_item_id: true,
        production_attempt_id: true,
        work_order_no: true,
        started_at: true,
        production_packages: {
          select: {
            ring_item_version_id: true,
            design_locks: { select: { final_confirmation_id: true } },
          },
        },
      },
    });
    if (!work?.production_packages) return null;
    const active = work.work_order_no.startsWith(REWORK_NUMBER_PREFIX)
      ? await activeHandoverRecovery(this.prisma, work.order_id)
      : undefined;
    const scope = active && readHandoverRecoveryPayload(active.payload_json);
    const item = scope?.targets.find(
      (target) =>
        target.ringItemId === work.ring_item_id &&
        target.ringItemVersionId ===
          work.production_packages?.ring_item_version_id,
    );
    const handoverRecovery = Boolean(
      item &&
      scope?.finalConfirmationId ===
        work.production_packages.design_locks.final_confirmation_id &&
      (await this.prisma.production_exceptions.findFirst({
        where: {
          id: item.exceptionId,
          production_attempt_id: work.production_attempt_id,
          status: 'RESOLVED',
          work_order_step_id: { not: null },
        },
        select: { id: true },
      })),
    );
    return {
      handoverRecovery,
      orderId: work.order_id,
      finalConfirmationId:
        work.production_packages.design_locks.final_confirmation_id,
      ringItemId: work.ring_item_id,
      ringItemVersionId: work.production_packages.ring_item_version_id,
      started: work.started_at !== null,
    };
  }

  async findClaimWorkOrder(workOrderId: string, jewelerId: string) {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        claim_id: { not: null },
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
      },
      select: { claim_id: true },
    });
    return work?.claim_id ?? undefined;
  }

  start(workOrderId: string, jewelerId: string, correctionAuthorized = false) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockWorkAttempt(tx, workOrderId);
      const work = await this.lockWork(tx, workOrderId, jewelerId);
      const rework = work.work_order_no.startsWith(REWORK_NUMBER_PREFIX);
      const remake = work.production_attempts.attempt_type === 'REMAKE';
      if ((rework || remake) && !correctionAuthorized)
        throw new ConflictException(
          'Revalidate the order before starting the correction Work Order',
        );
      if (work.started_at && ['IN_PROGRESS', 'COMPLETED'].includes(work.status))
        return this.response(work);
      if (
        work.status !== 'ASSIGNED' ||
        work.production_attempts.status !== (rework ? 'AWAITING_QC' : 'CREATED')
      )
        throw new ConflictException('Work Order cannot start');
      await this.requireSkills(tx, jewelerId, work);
      const now = new Date();
      await tx.production_attempts.update({
        where: { id: work.production_attempt_id },
        data: {
          status: 'IN_PROGRESS',
          started_at: rework ? undefined : now,
          completed_at: null,
        },
      });
      const row = await tx.work_orders.update({
        where: { id: work.id },
        data: { status: 'IN_PROGRESS', started_at: now },
        include: WORK_INCLUDE,
      });
      return this.response(row);
    });
  }

  getStep(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<StepWork> {
    return this.prisma.$transaction(async (tx) =>
      this.step(
        tx,
        await this.lockWork(tx, workOrderId, jewelerId),
        stepId,
        jewelerId,
        notes,
      ),
    );
  }

  beginMaterialStepCompletion(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, workOrderId, jewelerId);
      const condition = await this.step(tx, work, stepId, jewelerId, notes);
      if (condition.completed) return { ...condition, firstAttempt: false };
      const step = this.requireStep(work, stepId);
      const data = this.stepData(step);
      const intent = this.completionIntent(step);
      const allocationIds = condition.materials.map(
        ({ allocationId }) => allocationId,
      );
      if (
        intent &&
        !this.matchesCompletionIntent(intent, jewelerId, notes, allocationIds)
      ) {
        throw new ConflictException('STEP_COMPLETION_PENDING');
      }
      await tx.work_order_steps.update({
        where: { id: stepId },
        data: {
          step_data_json: {
            ...data,
            materialCompletion: {
              jewelerId,
              note: notes ?? null,
              allocationIds,
              retried: Boolean(intent),
            },
          },
        },
      });
      return { ...condition, firstAttempt: !intent };
    });
  }

  async releaseRejectedMaterialStepCompletion(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, workOrderId, jewelerId, false);
      const step = work.work_order_steps.find((item) => item.id === stepId);
      if (!step || step.status !== 'PENDING') return;
      const intent = this.completionIntent(step);
      const allocationIds = readStepMaterials(step.step_snapshot_json).map(
        ({ allocationId }) => allocationId,
      );
      if (
        !intent ||
        intent.retried !== false ||
        !this.matchesCompletionIntent(intent, jewelerId, notes, allocationIds)
      )
        return;

      const { materialCompletion: _intent, ...data } = this.stepData(step);
      await tx.work_order_steps.update({
        where: { id: stepId },
        data: { step_data_json: data },
      });
    });
  }

  completeStep(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, workOrderId, jewelerId);
      const condition = await this.step(tx, work, stepId, jewelerId, notes);
      if (condition.completed) return condition.completed;
      const step = this.requireStep(work, stepId);
      const allocationIds = condition.materials.map(
        ({ allocationId }) => allocationId,
      );
      if (
        allocationIds.length &&
        !this.matchesCompletionIntent(
          this.completionIntent(step),
          jewelerId,
          notes,
          allocationIds,
        )
      ) {
        throw new ConflictException(
          'The material step has no matching completion',
        );
      }
      const { materialCompletion: _intent, ...data } = this.stepData(step);
      const now = new Date();
      await tx.work_order_steps.update({
        where: { id: stepId },
        data: {
          status: 'COMPLETED',
          started_at: now,
          completed_at: now,
          performed_by_user_id: jewelerId,
          result: 'SUCCESS',
          note: notes ?? null,
          step_data_json: {
            ...data,
            allocations: condition.materials.map(
              ({ allocationId, kind, quantity, certifiedGemstoneId }) => ({
                allocationId,
                kind,
                quantity,
                ...(certifiedGemstoneId ? { certifiedGemstoneId } : {}),
              }),
            ),
          },
        },
      });
      return { stepId, status: 'COMPLETED', completedAt: now.toISOString() };
    });
  }

  complete(workOrderId: string, jewelerId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockWorkAttempt(tx, workOrderId);
      const work = await this.lockWork(tx, workOrderId, jewelerId);
      if (work.status === 'COMPLETED') return this.response(work);
      await this.requireNoOpenIncident(tx, work.id);
      if (
        work.status !== 'IN_PROGRESS' ||
        work.production_attempts.status !== 'IN_PROGRESS' ||
        !work.work_order_steps.length ||
        work.work_order_steps.some((step) => step.status !== 'COMPLETED')
      ) {
        throw new ConflictException(
          'Complete every required step before submitting the Work Order',
        );
      }
      const now = new Date();
      await tx.production_attempts.update({
        where: { id: work.production_attempt_id },
        data: { status: 'AWAITING_QC', completed_at: now },
      });
      const row = await tx.work_orders.update({
        where: { id: work.id },
        data: { status: 'COMPLETED', completed_at: now },
        include: WORK_INCLUDE,
      });
      return this.response(row);
    });
  }

  private async step(
    tx: Prisma.TransactionClient,
    work: WorkRow,
    stepId: string,
    jewelerId: string,
    notes?: string,
    allowLaser = false,
  ): Promise<StepWork> {
    const step = this.requireStep(work, stepId);
    if (step.step_code === 'LASER_ENGRAVE' && !allowLaser)
      throw new ConflictException(
        'Record the authorized laser execution to complete this step',
      );
    const result = {
      orderId: work.order_id,
      ringItemId: work.ring_item_id,
      attemptId: work.production_attempt_id,
      claimId: work.claim_id ?? undefined,
      materials: readStepMaterials(step.step_snapshot_json),
      ...(work.claims && { claim: work.claims }),
    };
    if (step.status === 'COMPLETED' && step.completed_at) {
      if (
        step.performed_by_user_id !== jewelerId ||
        step.note !== (notes ?? null)
      )
        throw new ConflictException('STEP_ALREADY_COMPLETED');
      return {
        ...result,
        completed: {
          stepId,
          status: step.status,
          completedAt: step.completed_at.toISOString(),
        },
      };
    }
    if (
      work.status !== 'IN_PROGRESS' ||
      step.status !== 'PENDING' ||
      work.work_order_steps.find((item) => item.status !== 'COMPLETED')?.id !==
        stepId
    ) {
      throw new ConflictException(
        'Production steps must follow the Work Order sequence',
      );
    }
    await this.requireNoOpenIncident(tx, work.id, step.id);
    await this.requireSkills(tx, jewelerId, work);
    return result;
  }

  private async requireNoOpenIncident(
    tx: Prisma.TransactionClient,
    workOrderId: string,
    stepId?: string,
  ) {
    const incident = await tx.production_exceptions.findFirst({
      where: {
        work_order_id: workOrderId,
        ...OPEN_INCIDENTS,
        ...(stepId && { work_order_step_id: stepId }),
      },
      select: { id: true },
    });
    if (incident) {
      throw new ConflictException('Resolve the open production incident first');
    }
  }

  private requireStep(work: WorkRow, stepId: string) {
    const step = work.work_order_steps.find((item) => item.id === stepId);
    if (!step) throw new NotFoundException('Production step not found');
    return step;
  }

  private stepData(
    step: WorkRow['work_order_steps'][number],
  ): Prisma.JsonObject {
    const data = step.step_data_json;
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  }

  /**
   * Readback of a material step completion that was started (stock may already be consumed in
   * Commerce) but not finished, e.g. after a lost response. The jeweler resends the same
   * completion; the note is shown only to the jeweler who started it.
   */
  private pendingCompletion(
    work: WorkDetailRow,
    stepId: string,
    managed: boolean,
  ): {
    completionPending?: true;
    pendingCompletionNote?: string;
    canResumePendingCompletion?: boolean;
  } {
    const row = work.work_order_steps.find((step) => step.id === stepId);
    if (!row || row.status === 'COMPLETED') return {};
    const intent = this.completionIntent(row);
    if (!intent) return {};
    const me = managed
      ? undefined
      : work.work_order_assignments[0]?.jeweler_user_id;
    const note = intent.note;
    const mine = me !== undefined && intent.jewelerId === me;
    return {
      completionPending: true,
      ...(mine && typeof note === 'string' && { pendingCompletionNote: note }),
      // J-BE-09: the signed-in jeweler started this intent on the still-planned materials of an
      // IN_PROGRESS Work Order, so resending it (same note, or no note when none is returned) is
      // accepted by the write path. A hint only: completeStep checks everything again.
      ...(!managed && {
        canResumePendingCompletion:
          mine &&
          work.status === 'IN_PROGRESS' &&
          this.matchesCompletionIntent(
            intent,
            me,
            typeof note === 'string' ? note : undefined,
            plannedAllocationIds(row.step_snapshot_json),
          ),
      }),
    };
  }

  private completionIntent(step: WorkRow['work_order_steps'][number]) {
    const intent = this.stepData(step).materialCompletion;
    return intent && typeof intent === 'object' && !Array.isArray(intent)
      ? intent
      : undefined;
  }

  private matchesCompletionIntent(
    intent: Prisma.JsonObject | undefined,
    jewelerId: string,
    notes: string | undefined,
    allocationIds: readonly string[],
  ) {
    const stored = intent?.allocationIds;
    return (
      intent?.jewelerId === jewelerId &&
      intent.note === (notes ?? null) &&
      Array.isArray(stored) &&
      stored.length === allocationIds.length &&
      stored.every((id, position) => id === allocationIds[position])
    );
  }

  private async requireSkills(
    tx: Prisma.TransactionClient,
    jewelerId: string,
    work: WorkRow,
  ) {
    const requirements = work.work_order_steps.flatMap((step) =>
      readRequiredSkills(step.required_skills_snapshot_json),
    );
    const skills = await tx.jeweler_skills.findMany({
      where: {
        jeweler_user_id: jewelerId,
        active: true,
        verified_at: { not: null },
        OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }],
      },
    });
    if (
      requirements.some(
        (req) =>
          !skills.some(
            (skill) =>
              skill.skill_code === req.skillCode && skill.level >= req.minLevel,
          ),
      )
    ) {
      throw new ConflictException(
        'Jeweler does not have the active, verified skills required for this Work Order',
      );
    }
    return skills;
  }

  private lockWorkAttempt(tx: Prisma.TransactionClient, workOrderId: string) {
    return tx.$queryRaw`
      SELECT attempt.id FROM production.production_attempts AS attempt
      JOIN production.work_orders AS work ON work.production_attempt_id = attempt.id
      WHERE work.id = ${workOrderId}::uuid FOR UPDATE OF attempt
    `;
  }

  private async lockWork(
    tx: Prisma.TransactionClient,
    workOrderId: string,
    jewelerId?: string,
    requireCurrentPackage = true,
  ) {
    await tx.$queryRaw`SELECT id FROM production.work_orders WHERE id = ${workOrderId}::uuid FOR UPDATE`;
    const row = await tx.work_orders.findFirst({
      where: {
        id: workOrderId,
        ...(jewelerId
          ? {
              work_order_assignments: {
                some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
              },
            }
          : {}),
      },
      include: WORK_INCLUDE,
    });
    if (!row) throw new NotFoundException('Work Order not found');
    if (jewelerId && row.claim_id) {
      const claim = await tx.claims.findUnique({
        where: { id: row.claim_id },
        select: {
          status: true,
          chain_of_custody_events: {
            orderBy: [{ handoff_at: 'desc' }, { id: 'desc' }],
            take: 1,
          },
        },
      });
      const custody = claim?.chain_of_custody_events[0];
      if (
        claim?.status !== 'RESOLUTION_IN_PROGRESS' ||
        custody?.to_holder_type !== 'JEWELER' ||
        custody.to_holder_id !== jewelerId
      ) {
        throw new ConflictException(
          'This jeweler does not hold the claim ring',
        );
      }
    }
    if (
      requireCurrentPackage &&
      row.claim_id === null &&
      (row.production_packages?.status !== 'CURRENT' ||
        row.production_packages.design_locks.status !== 'ACTIVE')
    ) {
      throw new ConflictException(
        'Work Order does not reference a current Production Package',
      );
    }
    return row;
  }

  private async lockProduction(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${orderId}::uuid::text, 0))`;
    if (
      await tx.fulfillment_events.findFirst({
        where: { order_id: orderId, event_type: 'ORDER_CANCELLATION_STARTED' },
        select: { id: true },
      })
    ) {
      throw new ConflictException('Order cancellation has stopped production');
    }
  }

  private assignment(assignmentId: string, assignedAt: Date) {
    return {
      assignmentId,
      status: 'ASSIGNED',
      assignedAt: assignedAt.toISOString(),
    };
  }

  private response(row: WorkRow): ProductionWorkOrder {
    const pkg = row.production_packages;
    const snapshot = row.work_order_steps[0]?.step_snapshot_json;
    if (
      !pkg ||
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      !snapshot.ring ||
      typeof snapshot.ring !== 'object' ||
      Array.isArray(snapshot.ring) ||
      typeof snapshot.ring.targetSize !== 'number'
    ) {
      throw new ConflictException(
        'Work Order is missing its production snapshot',
      );
    }
    const rawGems: unknown[] = Array.isArray(snapshot.ring.gemstones)
      ? snapshot.ring.gemstones
      : [];
    const gemstones = rawGems.flatMap((gem) => {
      if (
        !gem ||
        typeof gem !== 'object' ||
        !('gemstoneOptionId' in gem) ||
        typeof gem.gemstoneOptionId !== 'string' ||
        !('quantity' in gem) ||
        typeof gem.quantity !== 'number'
      )
        return [];
      return [
        {
          gemstoneOptionId: gem.gemstoneOptionId,
          quantity: gem.quantity,
          certifiedGemstoneId:
            'certifiedGemstoneId' in gem &&
            typeof gem.certifiedGemstoneId === 'string'
              ? gem.certifiedGemstoneId
              : undefined,
        },
      ];
    });
    const steps = row.work_order_steps.map((step) => ({
      stepId: step.id,
      code: step.step_code,
      name: step.step_name,
      sequence: step.sequence_no,
      status: step.status,
      instructions:
        step.step_snapshot_json &&
        typeof step.step_snapshot_json === 'object' &&
        !Array.isArray(step.step_snapshot_json) &&
        typeof step.step_snapshot_json.instructions === 'string'
          ? step.step_snapshot_json.instructions
          : undefined,
    }));
    const completed = steps.filter(
      (step) => step.status === 'COMPLETED',
    ).length;
    const currentStep = steps.find((step) => step.status !== 'COMPLETED');
    return {
      workOrderId: row.id,
      workOrderNo: row.work_order_no,
      workType: workTypeOf(row),
      orderId: row.order_id,
      claimId: row.claim_id ?? undefined,
      ringItemId: row.ring_item_id,
      attemptId: row.production_attempt_id,
      lockId: pkg.design_lock_id,
      packageId: pkg.id,
      personalizationPackage: lockedPackageType(pkg),
      status: row.status,
      attemptStatus: row.production_attempts.status,
      startedAt: row.started_at?.toISOString(),
      ringItemVersionId: pkg.ring_item_version_id,
      templateVariantId: pkg.template_variant_id,
      targetSize: snapshot.ring.targetSize,
      gemstones,
      steps,
      ...(currentStep && { currentStep }),
      progress: { completed, total: steps.length },
    };
  }
}

/** J-BE-09: allocation ids of a step's material snapshot; empty when the snapshot cannot be read. */
function plannedAllocationIds(snapshot: unknown): string[] {
  try {
    return readStepMaterials(snapshot).map(({ allocationId }) => allocationId);
  } catch {
    return [];
  }
}

/** J-BE-05: the sizes the latest after-sales QC of this Work Order measured, when recorded. */
function claimQcSizesOf(
  workOrderId: string,
  rows: readonly QcRoundRow[],
): ClaimQcSizes | undefined {
  const latest = rows.filter((row) => row.work_order_id === workOrderId).at(-1);
  const data = latest?.checklist_json;
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return undefined;
  const size = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? value
      : undefined;
  const before = size(data.measuredSizeBefore);
  const after = size(data.measuredSizeAfter);
  return before === undefined && after === undefined
    ? undefined
    : {
        ...(before !== undefined && { measuredSizeBefore: before }),
        ...(after !== undefined && { measuredSizeAfter: after }),
      };
}

/**
 * Service code of each claim attempt (keyed by production attempt id = the claim decision event
 * id), read from that decision event. Shared by the assigned list/detail and J-BE-06 history.
 */
export async function claimServiceCodesOf(
  prisma: LegacyPrismaService,
  rows: readonly { claim_id: string | null; production_attempt_id: string }[],
): Promise<Map<string, string>> {
  const claims = new Map(
    rows.flatMap((row) =>
      row.claim_id ? [[row.production_attempt_id, row.claim_id] as const] : [],
    ),
  );
  if (!claims.size) return new Map<string, string>();
  const events = await prisma.claim_events.findMany({
    where: { id: { in: [...claims.keys()] } },
    select: { id: true, claim_id: true, metadata_json: true },
  });
  return new Map(
    events.flatMap((event) => {
      const data = event.metadata_json;
      const code =
        data && typeof data === 'object' && !Array.isArray(data)
          ? data.serviceCode
          : undefined;
      return claims.get(event.id) === event.claim_id &&
        typeof code === 'string' &&
        code
        ? [[event.id, code] as const]
        : [];
    }),
  );
}
