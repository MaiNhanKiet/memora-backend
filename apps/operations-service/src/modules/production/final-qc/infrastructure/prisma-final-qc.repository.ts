import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ApplyFinalQcDispositionResponse,
  FinalQcQueueItem,
  FinalQcQueueStatus,
  GetOrderFinalQcProofResponse,
  ListFinalQcQueueResponse,
} from '@app/contracts';
import type {
  FinalQcRepository,
  FinalQcTarget,
  RecordFinalQcInput,
  ReworkFinalQcInput,
} from '../application/final-qc.repository';

interface Candidate {
  order_id: string;
  final_confirmation_id: string;
  lock_id: string;
  ring_item_id: string;
  ring_item_version_id: string;
  attempt_id: string | null;
  attempt_status: string | null;
  work_order_id: string | null;
  work_order_status: string | null;
  work_order_path: string[] | null;
  source_qc_id: string | null;
  qc_id: string | null;
  qc_result: string | null;
  qc_disposition: string | null;
  qc_count: number;
  qc_matches_ring: boolean;
}

const REWORK_NUMBER_PREFIX = 'WO-RW-';

// Keep one row per locked ring. A missing or incomplete round must block handover.
const CANDIDATES = Prisma.sql`
  SELECT lock.order_id, lock.final_confirmation_id, lock.id AS lock_id,
         item.ring_item_id, item.ring_item_version_id, attempt.id AS attempt_id,
         attempt.status AS attempt_status, work.id AS work_order_id,
         work.status AS work_order_status, work.path AS work_order_path,
         work.source_qc_id, qc.id AS qc_id, qc.result AS qc_result,
         qc.disposition AS qc_disposition, COALESCE(qc.total, 0) AS qc_count,
         COALESCE(qc.matches_ring, false) AS qc_matches_ring
  FROM production.design_locks AS lock
  JOIN production.design_lock_items AS item ON item.design_lock_id = lock.id
  LEFT JOIN LATERAL (
    SELECT a.id, a.status FROM production.production_attempts AS a
    WHERE a.ring_item_id = item.ring_item_id AND a.claim_id IS NULL
      AND a.attempt_type IN ('ORIGINAL', 'REMAKE')
    ORDER BY a.attempt_no DESC, a.created_at DESC, a.id DESC LIMIT 1
  ) AS attempt ON TRUE
  LEFT JOIN LATERAL (
    WITH RECURSIVE roots AS (
      SELECT w.id, w.status, w.production_package_id
      FROM production.work_orders AS w
      JOIN production.production_packages AS p ON p.id = w.production_package_id
      WHERE w.production_attempt_id = attempt.id AND w.claim_id IS NULL
        AND w.order_id = lock.order_id AND w.ring_item_id = item.ring_item_id
        AND p.design_lock_id = lock.id AND p.ring_item_id = item.ring_item_id
        AND p.ring_item_version_id = item.ring_item_version_id AND p.status = 'CURRENT'
        AND NOT starts_with(w.work_order_no, ${REWORK_NUMBER_PREFIX})
    ), rounds AS (
      SELECT id, status, production_package_id, ARRAY[id] AS path, NULL::uuid AS source_qc_id
      FROM roots WHERE (SELECT count(*) FROM roots) = 1
      UNION ALL
      SELECT repair.id, repair.status, repair.production_package_id,
             prior.path || repair.id, source.id AS source_qc_id
      FROM rounds AS prior
      JOIN production.qc_results AS source
        ON source.work_order_id = prior.id AND source.production_attempt_id = attempt.id
        AND source.ring_item_id = item.ring_item_id AND source.claim_id IS NULL
        AND source.qc_type = 'FINAL' AND source.result = 'FAIL'
        AND source.disposition = 'REWORK'
      JOIN production.work_orders AS repair
        ON repair.work_order_no = ${REWORK_NUMBER_PREFIX} || source.id::text
        AND repair.production_attempt_id = attempt.id AND repair.claim_id IS NULL
        AND repair.order_id = lock.order_id AND repair.ring_item_id = item.ring_item_id
        AND repair.production_package_id = prior.production_package_id
      JOIN production.work_order_steps AS task
        ON task.work_order_id = repair.id AND task.sequence_no = 1
        AND task.step_snapshot_json -> 'materials' = '[]'::jsonb
        AND jsonb_typeof(task.step_snapshot_json #> '{rework,reason}') = 'string'
        AND length(btrim(task.step_snapshot_json #>> '{rework,reason}')) BETWEEN 1 AND 1000
      JOIN production.work_order_steps AS original_step
        ON original_step.work_order_id = ANY(prior.path)
        AND original_step.id::text = task.step_snapshot_json #>> '{rework,sourceStepId}'
        AND original_step.status = 'COMPLETED' AND original_step.step_code = task.step_code
      WHERE prior.status = 'COMPLETED' AND NOT (repair.id = ANY(prior.path))
        AND NOT EXISTS (
          SELECT 1 FROM production.qc_results AS other
          WHERE other.work_order_id = prior.id AND other.claim_id IS NULL
            AND other.qc_type = 'FINAL' AND other.id <> source.id
        )
    )
    SELECT id, status, path, source_qc_id
    FROM rounds ORDER BY cardinality(path) DESC LIMIT 1
  ) AS work ON TRUE
  LEFT JOIN LATERAL (
    SELECT q.id, q.result, q.disposition, count(*) OVER ()::int AS total,
           (q.production_attempt_id = attempt.id AND q.ring_item_id = item.ring_item_id) AS matches_ring
    FROM production.qc_results AS q
    WHERE q.work_order_id = work.id AND q.claim_id IS NULL AND q.qc_type = 'FINAL'
    ORDER BY q.inspected_at DESC, q.id DESC LIMIT 1
  ) AS qc ON TRUE
  WHERE lock.status = 'ACTIVE'
`;

const QC_ELIGIBLE = Prisma.sql`
  work_order_status = 'COMPLETED' AND attempt_status IN ('AWAITING_QC', 'COMPLETED')
`;

@Injectable()
export class PrismaFinalQcRepository implements FinalQcRepository {
  constructor(private readonly prisma: PrismaService) {}

  async queue(
    orderId: string | undefined,
    page: number,
    limit: number,
    status: FinalQcQueueStatus,
  ): Promise<ListFinalQcQueueResponse> {
    const filters = {
      AWAITING_QC: Prisma.sql`${QC_ELIGIBLE} AND qc_count = 0`,
      AWAITING_DISPOSITION: Prisma.sql`
        ${QC_ELIGIBLE} AND qc_count = 1 AND qc_matches_ring
          AND qc_result = 'FAIL' AND qc_disposition IS NULL
      `,
      REWORK_IN_PROGRESS: Prisma.sql`
        source_qc_id IS NOT NULL AND work_order_status IN ('PLANNED', 'ASSIGNED', 'IN_PROGRESS')
      `,
    };
    const eligible = Prisma.sql`
      SELECT * FROM (${CANDIDATES}) AS candidate
      WHERE ${filters[status]}
      ${orderId ? Prisma.sql`AND order_id = ${orderId}::uuid` : Prisma.empty}
    `;
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Candidate[]>`
          SELECT * FROM (${eligible}) AS queue
          ORDER BY order_id, ring_item_id LIMIT ${limit} OFFSET ${(page - 1) * limit}
        `;
        const [count] = await tx.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total FROM (${eligible}) AS queue
        `;
        const steps =
          status === 'AWAITING_DISPOSITION'
            ? await this.eligibleSteps(
                tx,
                rows.flatMap((row) => row.work_order_path ?? []),
              )
            : [];
        const items = rows.map((row): FinalQcQueueItem => {
          if (!row.attempt_id || !row.work_order_id)
            throw new ConflictException('Invalid Final QC queue entry');
          const item = {
            orderId: row.order_id,
            ringItemId: row.ring_item_id,
            ringItemVersionId: row.ring_item_version_id,
            attemptId: row.attempt_id,
            workOrderId: row.work_order_id,
          };
          if (status === 'AWAITING_QC') return item;
          return {
            ...item,
            status,
            qcResultId:
              (status === 'REWORK_IN_PROGRESS'
                ? row.source_qc_id
                : row.qc_id) ?? undefined,
            workOrderStatus:
              status === 'REWORK_IN_PROGRESS'
                ? (row.work_order_status ?? undefined)
                : undefined,
            eligibleSteps:
              status === 'AWAITING_DISPOSITION'
                ? steps
                    .filter(({ step }) =>
                      row.work_order_path?.includes(step.work_order_id),
                    )
                    .map(({ step }) => ({
                      stepId: step.id,
                      code: step.step_code,
                      name: step.step_name,
                    }))
                : undefined,
          };
        });
        return { items, page, limit, total: count?.total ?? 0 };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async findTarget(attemptId: string): Promise<FinalQcTarget> {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { id: true },
    });
    if (!attempt) throw new NotFoundException('Production attempt not found');
    return this.getTarget(await this.getCandidate(this.prisma, attemptId));
  }

  async findDispositionTarget(qcResultId: string): Promise<FinalQcTarget> {
    const source = await this.prisma.qc_results.findUnique({
      where: { id: qcResultId },
      select: {
        production_attempt_id: true,
        qc_type: true,
        claim_id: true,
        result: true,
      },
    });
    if (!source) throw new NotFoundException('Final QC result not found');
    if (
      source.qc_type !== 'FINAL' ||
      source.claim_id ||
      source.result !== 'FAIL'
    )
      throw new ConflictException(
        'Only a failed production Final QC can be reworked',
      );
    return this.getTarget(
      await this.getCandidate(this.prisma, source.production_attempt_id),
    );
  }

  record(
    input: RecordFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAttempt(tx, target.attemptId);
      const candidate = await this.getCandidate(tx, target.attemptId, target);
      if (candidate.source_qc_id && !input.workOrderId)
        throw new BadRequestException(
          'Work Order ID is required for a rework QC round',
        );
      if (input.workOrderId && candidate.work_order_id !== input.workOrderId)
        throw new ConflictException(
          'The Work Order is no longer current for Final QC',
        );
      if (
        candidate.work_order_status !== 'COMPLETED' ||
        !['AWAITING_QC', 'COMPLETED'].some(
          (status) => status === candidate.attempt_status,
        )
      )
        throw new ConflictException(
          'Latest locked Work Order is not ready for Final QC',
        );
      if (
        candidate.qc_count > 1 ||
        (candidate.qc_id && !candidate.qc_matches_ring)
      )
        throw new ConflictException(
          'Work Order has conflicting Final QC records',
        );

      const existing = candidate.qc_id
        ? await tx.qc_results.findUniqueOrThrow({
            where: { id: candidate.qc_id },
          })
        : null;
      if (existing) {
        const checklist = existing.checklist_json;
        if (
          existing.production_attempt_id !== target.attemptId ||
          existing.ring_item_id !== target.ringItemId ||
          existing.disposition !== null ||
          existing.reviewer_user_id !== input.reviewerId ||
          existing.result !== input.result ||
          existing.notes !== (input.notes ?? null) ||
          checklist === null ||
          typeof checklist !== 'object' ||
          Array.isArray(checklist) ||
          !Object.entries(input.checklist).every(
            ([key, value]) => checklist[key] === value,
          )
        )
          throw new ConflictException(
            'Final QC already recorded for this Work Order',
          );
        return existing.id;
      }

      if (!canCreate) throw new ConflictException('Order is not in production');
      if (candidate.attempt_status !== 'AWAITING_QC')
        throw new ConflictException(
          'Production attempt is not awaiting Final QC',
        );
      const lineage = { in: candidate.work_order_path };
      const [assigned, performed] = await Promise.all([
        tx.work_order_assignments.findFirst({
          where: { work_order_id: lineage, jeweler_user_id: input.reviewerId },
          select: { id: true },
        }),
        tx.work_order_steps.findFirst({
          where: {
            work_order_id: lineage,
            performed_by_user_id: input.reviewerId,
          },
          select: { id: true },
        }),
      ]);
      if (assigned || performed)
        throw new ConflictException(
          'Final QC reviewer must be independent of production',
        );

      const qc = await tx.qc_results.create({
        data: {
          ring_item_id: target.ringItemId,
          work_order_id: candidate.work_order_id,
          production_attempt_id: target.attemptId,
          reviewer_user_id: input.reviewerId,
          result: input.result,
          checklist_json: { ...input.checklist },
          notes: input.notes,
        },
        select: { id: true },
      });
      if (input.result === 'PASS') {
        await tx.production_attempts.update({
          where: { id: target.attemptId },
          data: { status: 'COMPLETED', completed_at: new Date() },
        });
      }
      return qc.id;
    });
  }

  applyDisposition(
    input: ReworkFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<ApplyFinalQcDispositionResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAttempt(tx, target.attemptId);
      const candidate = await this.getCandidate(tx, target.attemptId, target);
      const workOrderNo = REWORK_NUMBER_PREFIX + input.qcResultId;
      const existing = await tx.work_orders.findUnique({
        where: { work_order_no: workOrderNo },
        include: { work_order_steps: true },
      });
      if (existing) {
        const snapshot = existing.work_order_steps[0]?.step_snapshot_json;
        const decision =
          snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
            ? snapshot.rework
            : null;
        if (
          !candidate.work_order_path.includes(existing.id) ||
          existing.work_order_steps.length !== 1 ||
          !decision ||
          typeof decision !== 'object' ||
          Array.isArray(decision) ||
          decision.sourceStepId !== input.stepId ||
          decision.reason !== input.reason
        )
          throw new ConflictException(
            'Final QC already has a different disposition',
          );
        return this.dispositionResponse(input.qcResultId, existing);
      }
      if (
        !canCreate ||
        candidate.attempt_status !== 'AWAITING_QC' ||
        candidate.work_order_status !== 'COMPLETED' ||
        candidate.qc_count !== 1 ||
        !candidate.qc_matches_ring ||
        candidate.qc_id !== input.qcResultId ||
        candidate.qc_result !== 'FAIL' ||
        candidate.qc_disposition !== null
      )
        throw new ConflictException('Final QC is no longer open for rework');

      const eligible = await this.eligibleSteps(
        tx,
        candidate.work_order_path,
        input.stepId,
      );
      const [selected] = eligible;
      if (!selected)
        throw new ConflictException(
          'Production step is not eligible for rework without materials',
        );

      const source = await tx.work_orders.findUniqueOrThrow({
        where: { id: candidate.work_order_id },
      });
      const { step, snapshot } = selected;
      const work = await tx.work_orders.create({
        data: {
          work_order_no: workOrderNo,
          order_id: target.orderId,
          ring_item_id: target.ringItemId,
          production_attempt_id: target.attemptId,
          production_package_id: source.production_package_id,
          production_route_id: source.production_route_id,
          route_version_no: source.route_version_no,
          created_by_user_id: input.managerId,
          work_order_steps: {
            create: {
              sequence_no: 1,
              step_code: step.step_code,
              step_name: step.step_name,
              required_permission_code: step.required_permission_code,
              required_skills_snapshot_json:
                step.required_skills_snapshot_json ?? [],
              step_snapshot_json: {
                ...snapshot,
                materials: [],
                rework: { sourceStepId: input.stepId, reason: input.reason },
              },
            },
          },
        },
      });
      await tx.qc_results.update({
        where: { id: input.qcResultId },
        data: { disposition: 'REWORK' },
      });
      return this.dispositionResponse(input.qcResultId, work);
    });
  }

  async getProof(
    orderId: string,
    finalConfirmationId: string,
  ): Promise<GetOrderFinalQcProofResponse> {
    const candidates = await this.prisma.$queryRaw<Candidate[]>`
      ${CANDIDATES} AND lock.order_id = ${orderId}::uuid
        AND lock.final_confirmation_id = ${finalConfirmationId}::uuid
    `;
    const items = candidates.flatMap((row) =>
      row.work_order_status === 'COMPLETED' &&
      (row.attempt_status === 'AWAITING_QC' ||
        row.attempt_status === 'COMPLETED') &&
      row.qc_count === 1 &&
      row.qc_matches_ring &&
      row.qc_result === 'PASS' &&
      row.qc_disposition === null &&
      row.qc_id
        ? [
            {
              ringItemId: row.ring_item_id,
              ringItemVersionId: row.ring_item_version_id,
              qcResultId: row.qc_id,
            },
          ]
        : [],
    );
    const lockId = candidates[0]?.lock_id;
    if (!lockId || candidates.length > 2 || items.length !== candidates.length)
      return { ready: false };
    return { ready: true, lockId, items };
  }

  private async getCandidate(
    tx: Prisma.TransactionClient,
    attemptId: string,
    target?: FinalQcTarget,
  ) {
    const [row] = await tx.$queryRaw<Candidate[]>`
      SELECT * FROM (${CANDIDATES}) AS candidate WHERE attempt_id = ${attemptId}::uuid
    `;
    if (!row?.attempt_id || !row.work_order_id || !row.work_order_path)
      throw new ConflictException('No current locked Work Order for Final QC');
    if (
      target &&
      (row.order_id !== target.orderId ||
        row.final_confirmation_id !== target.finalConfirmationId ||
        row.ring_item_id !== target.ringItemId ||
        row.ring_item_version_id !== target.ringItemVersionId)
    )
      throw new ConflictException('Production lock changed');
    return {
      ...row,
      attempt_id: row.attempt_id,
      work_order_id: row.work_order_id,
      work_order_path: row.work_order_path,
    };
  }

  private getTarget(row: Candidate & { attempt_id: string }): FinalQcTarget {
    return {
      attemptId: row.attempt_id,
      orderId: row.order_id,
      finalConfirmationId: row.final_confirmation_id,
      ringItemId: row.ring_item_id,
      ringItemVersionId: row.ring_item_version_id,
    };
  }

  private lockAttempt(tx: Prisma.TransactionClient, attemptId: string) {
    return tx.$queryRaw`
      SELECT id FROM production.production_attempts WHERE id = ${attemptId}::uuid FOR UPDATE
    `;
  }

  private async eligibleSteps(
    tx: Prisma.TransactionClient,
    workOrderIds: string[],
    stepId?: string,
  ) {
    const steps = await tx.work_order_steps.findMany({
      where: {
        work_order_id: { in: workOrderIds },
        id: stepId,
        status: 'COMPLETED',
      },
      orderBy: [{ sequence_no: 'asc' }, { id: 'asc' }],
    });
    return steps.flatMap((step) => {
      const snapshot = step.step_snapshot_json;
      if (
        step.step_code.includes('LASER') ||
        step.step_code.includes('ENGRAV') ||
        step.required_permission_code !== 'PRODUCTION_STEP_EXECUTE' ||
        !snapshot ||
        typeof snapshot !== 'object' ||
        Array.isArray(snapshot) ||
        !Array.isArray(snapshot.materials) ||
        snapshot.materials.length !== 0
      )
        return [];
      return [{ step, snapshot }];
    });
  }

  private dispositionResponse(
    qcResultId: string,
    work: { id: string; production_attempt_id: string; status: string },
  ): ApplyFinalQcDispositionResponse {
    return {
      qcResultId,
      disposition: 'REWORK',
      attemptId: work.production_attempt_id,
      workOrderId: work.id,
      workOrderStatus: work.status,
    };
  }
}
