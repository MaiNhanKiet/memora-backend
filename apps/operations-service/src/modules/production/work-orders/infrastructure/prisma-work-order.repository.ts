import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type {
  CertifiedStoneDecision,
  ProductionMaterialAllocation,
  ProductionOrderRing,
  ProductionWorkOrder,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ProductionPreparation,
  RemakePreparation,
  WorkOrderRepository,
  StepWork,
} from '../application/work-order.repository';
import {
  readRequiredSkills,
  readStepMaterials,
  resolveProductionSteps,
} from './work-order-snapshots';

const WORK_INCLUDE = {
  production_packages: { include: { design_locks: true } },
  production_attempts: true,
  work_order_steps: { orderBy: { sequence_no: 'asc' as const } },
} as const;
type WorkRow = Prisma.work_ordersGetPayload<{ include: typeof WORK_INCLUDE }>;
const REWORK_NUMBER_PREFIX = 'WO-RW-';
const REMAKE_NUMBER_PREFIX = 'WO-RM-';
const POST_SCRAP_REMAKE = 'POST_SCRAP_REMAKE';
const PRIMARY_WORK_ORDER = { not: { startsWith: REWORK_NUMBER_PREFIX } };

@Injectable()
export class PrismaWorkOrderRepository implements WorkOrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  prepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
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
      const now = new Date();
      if (
        route.status !== 'ACTIVE' ||
        (route.effective_from && route.effective_from > now) ||
        (route.effective_to && route.effective_to <= now)
      ) {
        throw new ConflictException('An active Production Route is required');
      }
      const steps = resolveProductionSteps(route.steps_json, ring);
      const checksum = createHash('sha256')
        .update(JSON.stringify([lock.lock_hash, ring]))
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
    if (
      roots.length !== 1 ||
      source.status !== 'COMPLETED' ||
      !source.production_packages
    ) {
      throw new ConflictException(
        'The locked primary Work Order is required for remake',
      );
    }
    const steps = source.work_order_steps.map((step) => {
      const snapshot = step.step_snapshot_json;
      if (
        step.status !== 'COMPLETED' ||
        step.required_permission_code !== 'PRODUCTION_STEP_EXECUTE' ||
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
    if (
      codes[0] !== 'PREPARE' ||
      codes.at(-1) !== 'FINISHING' ||
      new Set(codes).size !== codes.length ||
      codes.some((code) => code.includes('LASER') || code.includes('ENGRAV')) ||
      (ring.standardSize !== ring.targetSize && !codes.includes('RESIZE')) ||
      Boolean(ring.gemstones?.length) !== codes.includes('GEMSTONE_SETTING')
    )
      throw new ConflictException(
        'The locked route cannot be used for this remake',
      );

    return {
      orderId,
      lockId: source.production_packages.design_lock_id,
      packageId: source.production_packages.id,
      routeId: source.production_route_id,
      routeVersion: source.route_version_no,
      sourceWorkOrderId: source.id,
      ring,
      steps,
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
        : undefined;
      const previous = await tx.work_orders.findFirst({
        where: {
          production_attempt_id: input.attemptId,
          claim_id: null,
          work_order_no: workOrderNo ?? PRIMARY_WORK_ORDER,
        },
        include: WORK_INCLUDE,
      });
      if (previous) {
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
        !materials.length ||
        new Set(materials.map((row) => row.allocationId)).size !==
          materials.length ||
        materials.some((row) => !materialKinds.includes(row.kind)) ||
        !materials.some((row) => row.kind === 'RING_BLANK')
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
      const row = await tx.work_orders.create({
        data: {
          work_order_no: workOrderNo ?? `WO-${randomUUID()}`,
          order_id: input.orderId,
          ring_item_id: input.ring.ringItemId,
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
              required_permission_code: 'PRODUCTION_STEP_EXECUTE',
              required_skills_snapshot_json: step.requiredSkills.map(
                (skill) => ({ ...skill }),
              ),
              step_snapshot_json: {
                instructions: step.instructions ?? null,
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

  assign(
    workOrderId: string,
    jewelerId: string,
    managerId: string,
    reason?: string,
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
      return this.assignment(placed.id, placed.assigned_at);
    });
  }

  async list(
    jewelerId: string,
    status: string | undefined,
    page: number,
    limit: number,
  ) {
    const where = {
      status,
      claim_id: null,
      work_order_assignments: {
        some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
      },
      production_packages: {
        is: { status: 'CURRENT', design_locks: { status: 'ACTIVE' } },
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.work_orders.findMany({
        where,
        include: WORK_INCLUDE,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.work_orders.count({ where }),
    ]);
    return { items: rows.map((row) => this.response(row)), total, page, limit };
  }

  async get(workOrderId: string, jewelerId: string) {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        claim_id: null,
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
      },
      include: WORK_INCLUDE,
    });
    if (!work) throw new NotFoundException('Assigned Work Order not found');
    return this.response(work);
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
    return {
      orderId: work.order_id,
      finalConfirmationId:
        work.production_packages.design_locks.final_confirmation_id,
      ringItemId: work.ring_item_id,
      ringItemVersionId: work.production_packages.ring_item_version_id,
      started: work.started_at !== null,
    };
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
  ): Promise<StepWork> {
    const step = work.work_order_steps.find((item) => item.id === stepId);
    if (!step) throw new NotFoundException('Production step not found');
    const result = {
      orderId: work.order_id,
      ringItemId: work.ring_item_id,
      attemptId: work.production_attempt_id,
      materials: readStepMaterials(step.step_snapshot_json),
    };
    if (step.status === 'COMPLETED' && step.completed_at) {
      if (
        step.performed_by_user_id !== jewelerId ||
        step.note !== (notes ?? null)
      )
        throw new ConflictException('Production step is already completed');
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
    await this.requireSkills(tx, jewelerId, work);
    return result;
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
  ) {
    await tx.$queryRaw`SELECT id FROM production.work_orders WHERE id = ${workOrderId}::uuid FOR UPDATE`;
    const row = await tx.work_orders.findFirst({
      where: {
        id: workOrderId,
        claim_id: null,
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
    if (
      row.production_packages?.status !== 'CURRENT' ||
      row.production_packages.design_locks.status !== 'ACTIVE'
    ) {
      throw new ConflictException(
        'Work Order does not reference a current Production Package',
      );
    }
    return row;
  }

  private async lockProduction(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${orderId}::uuid::text, 0))`;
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
    return {
      workOrderId: row.id,
      orderId: row.order_id,
      ringItemId: row.ring_item_id,
      attemptId: row.production_attempt_id,
      lockId: pkg.design_lock_id,
      packageId: pkg.id,
      status: row.status,
      attemptStatus: row.production_attempts.status,
      startedAt: row.started_at?.toISOString(),
      ringItemVersionId: pkg.ring_item_version_id,
      templateVariantId: pkg.template_variant_id,
      targetSize: snapshot.ring.targetSize,
      gemstones,
      steps: row.work_order_steps.map((step) => ({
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
      })),
    };
  }
}
