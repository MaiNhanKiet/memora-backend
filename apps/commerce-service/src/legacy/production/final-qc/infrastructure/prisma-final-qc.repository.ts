import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Prisma } from '../../../../../generated/legacy/client';
import { readStoredQcEvidence } from '../application/final-qc-evidence.use-case';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { queueProductionNotice } from '../../../fulfillment/shared/production-notices/production-notice-events';
import type {
  ApplyFinalQcDispositionResponse,
  CertifiedStoneDecision,
  ReplacementCertificate,
  FinalQcErrorCode,
  FinalQcLaserExecution,
  FinalQcQueueStatus,
  GetOrderFinalQcProofResponse,
  ResolveHandoverExceptionResponse,
  FinalQcScrapEligibleMaterial,
  ProductionWriteOffItem,
  ProductionWriteOffMovement,
} from '@app/contracts';
import type {
  FinalQcDispositionInput,
  FinalQcEngravingEvidence,
  FinalQcQueueRecord,
  FinalQcQueueRecords,
  FinalQcRepository,
  FinalQcTarget,
  RecordFinalQcInput,
  RemakeDecision,
  ReworkFinalQcInput,
  ScrapDecision,
  ScrapFinalQcInput,
  ResolveScrapInput,
  ResolveHandoverInput,
  ScrapRecovery,
} from '../application/final-qc.repository';
import { readStoredEngraving } from '../../work-orders/infrastructure/work-order-snapshots';

import {
  activeHandoverRecovery,
  HANDOVER_DAMAGE_EXCEPTION,
  readHandoverRecoveryPayload,
} from '../../../fulfillment/handover/infrastructure/handover-recovery-events';

/** F2: an engraving defect is fixed by REMAKE (new blank, same locked artwork), never REWORK. */
const ENGRAVING_REMAKE_ONLY: FinalQcErrorCode =
  'FINAL_QC_ENGRAVING_REMAKE_ONLY';

function jsonObject(value: unknown): value is Prisma.JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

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
const REMAKE_NUMBER_PREFIX = 'WO-RM-';
const SCRAP_EXCEPTION_TYPE = 'FINAL_QC_SCRAP';
const POST_SCRAP_REMAKE = 'POST_SCRAP_REMAKE';

interface ScrapRecord {
  id: string;
  work_order_id: string;
  production_attempt_id: string;
  reason: string;
  status: string;
  resolution_note: string | null;
  reviewed_at: Date | null;
  resolved_at: Date | null;
}

interface RecoverySelection {
  managerId: string;
  approvedAt: string;
  stones: CertifiedStoneDecision[];
}

interface StoredRecovery {
  version: 1;
  newAttemptId: string;
  selections: RecoverySelection[];
  canReselect: boolean;
  acceptedStones?: CertifiedStoneDecision[];
}

function isStoneDecision(value: unknown): value is CertifiedStoneDecision {
  if (!value || typeof value !== 'object') return false;
  return (
    'sourceAllocationId' in value &&
    isUUID(value.sourceAllocationId) &&
    'inspectionNote' in value &&
    typeof value.inspectionNote === 'string' &&
    'certificateNumber' in value &&
    typeof value.certificateNumber === 'string' &&
    'action' in value &&
    (value.action === 'REUSE_ORIGINAL' ||
      (value.action === 'REPLACE_EQUIVALENT' &&
        'replacementGemstoneId' in value &&
        isUUID(value.replacementGemstoneId)))
  );
}

function isRecoverySelection(value: unknown): value is RecoverySelection {
  return (
    !!value &&
    typeof value === 'object' &&
    'managerId' in value &&
    isUUID(value.managerId) &&
    'approvedAt' in value &&
    typeof value.approvedAt === 'string' &&
    'stones' in value &&
    Array.isArray(value.stones) &&
    value.stones.every(isStoneDecision)
  );
}

function readRecovery(note: string | null): StoredRecovery {
  let data: unknown;
  try {
    data = JSON.parse(note ?? '');
  } catch (cause) {
    throw new ConflictException('Invalid recovery decision', { cause });
  }
  if (
    !data ||
    typeof data !== 'object' ||
    !('version' in data) ||
    data.version !== 1 ||
    !('newAttemptId' in data) ||
    typeof data.newAttemptId !== 'string' ||
    !isUUID(data.newAttemptId) ||
    !('selections' in data) ||
    !Array.isArray(data.selections) ||
    !data.selections.length ||
    !data.selections.every(isRecoverySelection) ||
    !('canReselect' in data) ||
    typeof data.canReselect !== 'boolean'
  )
    throw new ConflictException('Invalid recovery decision');
  const acceptedStones =
    'acceptedStones' in data ? data.acceptedStones : undefined;
  if (
    acceptedStones !== undefined &&
    (!Array.isArray(acceptedStones) || !acceptedStones.every(isStoneDecision))
  )
    throw new ConflictException('Invalid completed recovery selection');
  return {
    version: 1,
    newAttemptId: data.newAttemptId,
    selections: data.selections,
    canReselect: data.canReselect,
    acceptedStones,
  };
}

function sameResourceSelection(
  first: CertifiedStoneDecision[],
  second: CertifiedStoneDecision[],
) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function isWriteOffItem(value: unknown): value is ProductionWriteOffItem {
  return (
    !!value &&
    typeof value === 'object' &&
    'allocationId' in value &&
    typeof value.allocationId === 'string' &&
    isUUID(value.allocationId) &&
    'quantity' in value &&
    typeof value.quantity === 'number' &&
    Number.isInteger(value.quantity) &&
    value.quantity > 0 &&
    value.quantity <= 2147483647
  );
}

function isWriteOffMovement(
  value: unknown,
): value is ProductionWriteOffMovement {
  return (
    isWriteOffItem(value) && 'movementId' in value && isUUID(value.movementId)
  );
}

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
    SELECT a.id, a.status, a.attempt_type, a.parent_attempt_id
    FROM production.production_attempts AS a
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
        AND (attempt.attempt_type = 'ORIGINAL' OR EXISTS (
          SELECT 1 FROM production.qc_results AS decision
          JOIN production.production_attempts AS parent ON parent.id = decision.production_attempt_id
          JOIN production.work_orders AS source ON source.id = decision.work_order_id
          WHERE decision.production_attempt_id = attempt.parent_attempt_id
            AND decision.ring_item_id = item.ring_item_id AND decision.claim_id IS NULL
            AND decision.qc_type = 'FINAL' AND decision.result = 'FAIL'
            AND parent.ring_item_id = item.ring_item_id AND parent.claim_id IS NULL
            AND (
              (decision.disposition = 'REMAKE' AND parent.status = 'FAILED')
              OR (decision.disposition = 'SCRAP' AND parent.status = 'SCRAPPED'
                AND EXISTS (
                  SELECT 1 FROM production.production_exceptions AS recovery
                  WHERE recovery.production_attempt_id = parent.id
                    AND recovery.work_order_id = decision.work_order_id
                    AND recovery.exception_type = ${POST_SCRAP_REMAKE}
                    AND recovery.status = 'RESOLVED'
                )
              )
            )
            AND source.status = 'COMPLETED' AND source.claim_id IS NULL
            AND source.order_id = lock.order_id AND source.ring_item_id = item.ring_item_id
            AND source.production_attempt_id = parent.id
            AND source.production_package_id = w.production_package_id
            AND w.work_order_no = ${REMAKE_NUMBER_PREFIX} || decision.id::text
        ))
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
        AND source.qc_type = 'FINAL'
        AND (
          (source.result = 'FAIL' AND source.disposition = 'REWORK') OR
          (source.result = 'PASS' AND source.disposition IS NULL)
        )
      JOIN production.work_orders AS repair
        ON (
          (source.result = 'FAIL' AND repair.work_order_no = ${REWORK_NUMBER_PREFIX} || source.id::text) OR
          (source.result = 'PASS' AND EXISTS (
            SELECT 1 FROM production.production_exceptions handover
            WHERE handover.exception_type = ${HANDOVER_DAMAGE_EXCEPTION}
              AND handover.status = 'RESOLVED' AND handover.work_order_step_id IS NOT NULL
              AND handover.work_order_id = prior.id AND handover.production_attempt_id = attempt.id
              AND repair.work_order_no = ${REWORK_NUMBER_PREFIX} || handover.id::text
          ))
        )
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
  constructor(private readonly prisma: LegacyPrismaService) {}

  async queue(
    orderId: string | undefined,
    page: number,
    limit: number,
    status: FinalQcQueueStatus,
  ): Promise<FinalQcQueueRecords> {
    if (status === 'REMAKE_IN_PROGRESS')
      return this.queueRemakes(orderId, page, limit);
    if (status === 'SCRAP_PENDING' || status === 'SCRAPPED')
      return this.queueScraps(orderId, page, limit, status);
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
        const roots = rows.flatMap(
          (row) => row.work_order_path?.slice(0, 1) ?? [],
        );
        const scrapMaterials =
          status === 'AWAITING_DISPOSITION'
            ? await this.scrapMaterials(tx, roots)
            : undefined;
        const evidence = await this.engravingEvidence(tx, roots);
        const items = rows.map((row): FinalQcQueueRecord => {
          if (!row.attempt_id || !row.work_order_id)
            throw new ConflictException('Invalid Final QC queue entry');
          const item = {
            orderId: row.order_id,
            ringItemId: row.ring_item_id,
            ringItemVersionId: row.ring_item_version_id,
            attemptId: row.attempt_id,
            workOrderId: row.work_order_id,
            ...evidence.get(row.work_order_path?.[0] ?? ''),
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
            scrapEligibleMaterials:
              status === 'AWAITING_DISPOSITION'
                ? (scrapMaterials?.get(row.work_order_path?.[0] ?? '') ?? [])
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

  private async queueScraps(
    orderId: string | undefined,
    page: number,
    limit: number,
    status: 'SCRAP_PENDING' | 'SCRAPPED',
  ): Promise<FinalQcQueueRecords> {
    const complete = status === 'SCRAPPED';
    const eligible = complete
      ? Prisma.sql`
      SELECT decision.id, decision.work_order_id, decision.production_attempt_id,
             decision.reason, decision.status, decision.resolution_note,
             decision.reviewed_at, decision.resolved_at,
             work.order_id, work.ring_item_id, package.ring_item_version_id,
             recovery.resolution_note AS recovery_note, recovery.reason AS recovery_reason,
             replacement.id AS new_work_order_id, (latest.id = attempt.id) AS current_source
      FROM production.production_exceptions AS decision
      JOIN production.production_attempts AS attempt ON attempt.id = decision.production_attempt_id
      JOIN production.qc_results AS qc ON qc.id = decision.id
      JOIN production.work_orders AS work ON work.id = decision.work_order_id
      JOIN production.production_packages AS package ON package.id = work.production_package_id
      JOIN production.design_locks AS lock ON lock.id = package.design_lock_id
      JOIN production.design_lock_items AS item ON item.design_lock_id = lock.id
         AND item.ring_item_id = work.ring_item_id AND item.ring_item_version_id = package.ring_item_version_id
      JOIN LATERAL (
        SELECT child.id FROM production.production_attempts AS child
        WHERE child.ring_item_id = work.ring_item_id AND child.claim_id IS NULL
          AND child.attempt_type IN ('ORIGINAL', 'REMAKE')
        ORDER BY child.attempt_no DESC LIMIT 1
      ) AS latest ON TRUE
      LEFT JOIN production.production_exceptions AS recovery
        ON recovery.production_attempt_id = attempt.id AND recovery.work_order_id = work.id
        AND recovery.exception_type = ${POST_SCRAP_REMAKE}
      LEFT JOIN production.work_orders AS replacement
        ON replacement.work_order_no = ${REMAKE_NUMBER_PREFIX} || decision.id::text
        AND replacement.order_id = work.order_id AND replacement.ring_item_id = work.ring_item_id
        AND replacement.production_package_id = package.id
      WHERE decision.exception_type = ${SCRAP_EXCEPTION_TYPE} AND decision.status = 'RESOLVED'
        AND attempt.status = 'SCRAPPED' AND attempt.ring_item_id = work.ring_item_id AND attempt.claim_id IS NULL
        AND work.status = 'COMPLETED' AND work.claim_id IS NULL
        AND work.production_attempt_id = attempt.id AND work.order_id = lock.order_id
        AND package.status = 'CURRENT' AND lock.status = 'ACTIVE'
        AND qc.work_order_id = work.id AND qc.production_attempt_id = attempt.id
        AND qc.ring_item_id = work.ring_item_id AND qc.claim_id IS NULL
        AND qc.qc_type = 'FINAL' AND qc.result = 'FAIL' AND qc.disposition = 'SCRAP'
      ${orderId ? Prisma.sql`AND work.order_id = ${orderId}::uuid` : Prisma.empty}
    `
      : Prisma.sql`
      SELECT decision.id, decision.work_order_id, decision.production_attempt_id,
             decision.reason, decision.status, decision.resolution_note,
             decision.reviewed_at, decision.resolved_at,
             candidate.order_id, candidate.ring_item_id, candidate.ring_item_version_id
      FROM (${CANDIDATES}) AS candidate
      JOIN production.production_exceptions AS decision
        ON decision.id = candidate.qc_id
        AND decision.production_attempt_id = candidate.attempt_id
        AND decision.work_order_id = candidate.work_order_id
      WHERE decision.exception_type = ${SCRAP_EXCEPTION_TYPE}
        AND decision.status = ${complete ? 'RESOLVED' : 'APPROVED'}
        AND candidate.attempt_status = ${complete ? 'SCRAPPED' : 'AWAITING_QC'}
        AND candidate.qc_disposition = 'SCRAP' AND candidate.qc_result = 'FAIL'
        AND candidate.qc_count = 1 AND candidate.qc_matches_ring AND candidate.work_order_status = 'COMPLETED'
      ${orderId ? Prisma.sql`AND candidate.order_id = ${orderId}::uuid` : Prisma.empty}
    `;
    const [rows, counts] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<
          (ScrapRecord &
            Pick<
              Candidate,
              'order_id' | 'ring_item_id' | 'ring_item_version_id'
            > & {
              recovery_note?: string | null;
              recovery_reason?: string | null;
              new_work_order_id?: string | null;
              current_source?: boolean;
            })[]
        >`
        SELECT * FROM (${eligible}) AS queue
        ORDER BY order_id, ring_item_id, id LIMIT ${limit} OFFSET ${(page - 1) * limit}
      `,
        this.prisma.$queryRaw<
          { total: number }[]
        >`SELECT count(*)::int AS total FROM (${eligible}) AS queue`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const roots =
      complete && rows.length
        ? await this.prisma.work_orders.findMany({
            where: {
              production_attempt_id: {
                in: rows.map((row) => row.production_attempt_id),
              },
              claim_id: null,
              work_order_no: { not: { startsWith: REWORK_NUMBER_PREFIX } },
            },
            select: { id: true, production_attempt_id: true },
          })
        : [];
    const materials = await this.scrapMaterials(
      this.prisma,
      roots.map((root) => root.id),
    );
    return {
      items: rows.map((row): FinalQcQueueRecord => {
        const scrapDecision = this.scrapDecision(row);
        const recovery = row.recovery_note
          ? readRecovery(row.recovery_note)
          : undefined;
        const root = roots.find(
          (work) => work.production_attempt_id === row.production_attempt_id,
        );
        const certifiedStones = (materials.get(root?.id ?? '') ?? [])
          .filter((entry) => entry.kind === 'CERTIFIED_GEMSTONE')
          .map((entry) => ({
            sourceAllocationId: entry.allocationId,
            writtenOff: !!scrapDecision.writeOffs?.some(
              (movement) => movement.allocationId === entry.allocationId,
            ),
          }));
        return {
          orderId: row.order_id,
          ringItemId: row.ring_item_id,
          ringItemVersionId: row.ring_item_version_id,
          attemptId: row.production_attempt_id,
          workOrderId: row.work_order_id,
          workOrderStatus: 'COMPLETED',
          status,
          qcResultId: row.id,
          scrapDecision,
          scrapExceptionId: complete ? row.id : undefined,
          newAttemptId: recovery?.newAttemptId,
          newWorkOrderId: row.new_work_order_id ?? undefined,
          remakeReason: row.recovery_reason ?? undefined,
          certifiedStones: complete ? certifiedStones : undefined,
          certifiedStoneDecisions:
            recovery?.acceptedStones ?? recovery?.selections.at(-1)?.stones,
          remakeStatus: recovery
            ? row.new_work_order_id
              ? 'PLANNED'
              : recovery.canReselect
                ? 'REQUIRES_MATERIAL_DECISION'
                : 'PENDING'
            : row.current_source
              ? certifiedStones.length
                ? 'REQUIRES_MATERIAL_DECISION'
                : 'AVAILABLE'
              : undefined,
        };
      }),
      page,
      limit,
      total: counts[0]?.total ?? 0,
    };
  }

  private async queueRemakes(
    orderId: string | undefined,
    page: number,
    limit: number,
  ): Promise<FinalQcQueueRecords> {
    const eligible = Prisma.sql`
      SELECT
        candidate.order_id AS "orderId", candidate.ring_item_id AS "ringItemId",
        candidate.ring_item_version_id AS "ringItemVersionId",
        parent.id AS "attemptId", source.id AS "workOrderId", decision.id AS "qcResultId",
        remake.id AS "newAttemptId", remake.reason AS "remakeReason",
        candidate.work_order_id AS "newWorkOrderId", candidate.work_order_status AS "workOrderStatus"
      FROM (${CANDIDATES}) AS candidate
      JOIN production.production_attempts AS remake
        ON remake.id = candidate.attempt_id AND remake.attempt_type = 'REMAKE'
      JOIN production.production_attempts AS parent
        ON parent.id = remake.parent_attempt_id AND parent.ring_item_id = candidate.ring_item_id
        AND parent.status = 'FAILED' AND parent.claim_id IS NULL
      JOIN production.qc_results AS decision
        ON decision.production_attempt_id = parent.id AND decision.ring_item_id = candidate.ring_item_id
        AND decision.qc_type = 'FINAL' AND decision.result = 'FAIL' AND decision.disposition = 'REMAKE'
        AND decision.claim_id IS NULL
      JOIN production.work_orders AS source
        ON source.id = decision.work_order_id AND source.production_attempt_id = parent.id
        AND source.order_id = candidate.order_id AND source.ring_item_id = candidate.ring_item_id
        AND source.claim_id IS NULL AND source.status = 'COMPLETED'
      JOIN production.production_packages AS package
        ON package.id = source.production_package_id AND package.status = 'CURRENT'
        AND package.design_lock_id = candidate.lock_id AND package.ring_item_id = candidate.ring_item_id
        AND package.ring_item_version_id = candidate.ring_item_version_id
      WHERE candidate.source_qc_id IS NULL AND (
        (remake.status = 'CREATED' AND candidate.work_order_id IS NULL)
        OR candidate.work_order_status IN ('PLANNED','ASSIGNED','IN_PROGRESS')
      )
      ${orderId ? Prisma.sql`AND candidate.order_id = ${orderId}::uuid` : Prisma.empty}
    `;
    const [rows, counts] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<
          (Omit<FinalQcQueueRecord, 'newWorkOrderId' | 'workOrderStatus'> & {
            newWorkOrderId: string | null;
            workOrderStatus: string | null;
          })[]
        >`
        ${eligible}
        ORDER BY candidate.order_id, candidate.ring_item_id LIMIT ${limit} OFFSET ${(page - 1) * limit}
      `,
        this.prisma.$queryRaw<
          { total: number }[]
        >`SELECT count(*)::int AS total FROM (${eligible}) AS queue`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map((row) => ({
        ...row,
        status: 'REMAKE_IN_PROGRESS',
        newWorkOrderId: row.newWorkOrderId ?? undefined,
        workOrderStatus: row.workOrderStatus ?? undefined,
      })),
      page,
      limit,
      total: counts[0]?.total ?? 0,
    };
  }

  async findTarget(attemptId: string): Promise<FinalQcTarget> {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { id: true },
    });
    if (!attempt) throw new NotFoundException('Production attempt not found');
    return this.getTarget(await this.getCandidate(this.prisma, attemptId));
  }

  async findEngravingSource(target: FinalQcTarget) {
    const packages = await this.prisma.production_packages.findMany({
      where: {
        ring_item_id: target.ringItemId,
        ring_item_version_id: target.ringItemVersionId,
        status: 'CURRENT',
        design_locks: {
          order_id: target.orderId,
          final_confirmation_id: target.finalConfirmationId,
          status: 'ACTIVE',
        },
      },
      select: {
        laser_svg_asset_key: true,
        placement_snapshot_json: true,
        mapping_version: true,
      },
      take: 2,
    });
    if (packages.length !== 1)
      throw new ConflictException('No current locked Work Order for Final QC');
    const source = readStoredEngraving(packages[0])?.sourceType;
    return source === 'FINGERPRINT' || source === 'SOUNDWAVE'
      ? source
      : undefined;
  }

  async findAttemptClaimId(attemptId: string) {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { claim_id: true },
    });
    if (!attempt) throw new NotFoundException('Production attempt not found');
    return attempt.claim_id ?? undefined;
  }

  async findEngravingEvidence(
    attemptId: string,
  ): Promise<FinalQcEngravingEvidence> {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { claim_id: true },
    });
    if (attempt?.claim_id) {
      // 08: claim work shows only its own Work Order (the latest of the attempt, as claimTarget
      // reads it), and an engraving only when that work re-engraves (C-12 / Q10).
      const work = await this.prisma.work_orders.findFirst({
        where: { production_attempt_id: attemptId, claim_id: attempt.claim_id },
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          work_order_steps: {
            where: { step_code: 'LASER_ENGRAVE' },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!work?.work_order_steps.length) return {};
      return (
        (
          await this.engravingEvidence(this.prisma, [work.id], attempt.claim_id)
        ).get(work.id) ?? {}
      );
    }
    const roots = await this.prisma.work_orders.findMany({
      where: {
        production_attempt_id: attemptId,
        claim_id: null,
        work_order_no: { not: { startsWith: REWORK_NUMBER_PREFIX } },
      },
      select: { id: true },
      take: 2,
    });
    if (roots.length !== 1) return {};
    return (
      (await this.engravingEvidence(this.prisma, [roots[0].id])).get(
        roots[0].id,
      ) ?? {}
    );
  }

  /**
   * Per primary Work Order: the locked FP/SW artwork and the laser run of its LASER_ENGRAVE step.
   * `claimId` reads the Work Orders of that claim; by default only original-order Work Orders.
   */
  private async engravingEvidence(
    tx: Prisma.TransactionClient,
    workOrderIds: string[],
    claimId: string | null = null,
  ) {
    const evidence = new Map<string, FinalQcEngravingEvidence>();
    if (!workOrderIds.length) return evidence;
    const works = await tx.work_orders.findMany({
      where: { id: { in: workOrderIds }, claim_id: claimId },
      select: {
        id: true,
        production_packages: {
          select: {
            laser_svg_asset_key: true,
            placement_snapshot_json: true,
            mapping_version: true,
          },
        },
        work_order_steps: {
          where: { step_code: 'LASER_ENGRAVE', status: 'COMPLETED' },
          select: { id: true, step_data_json: true },
        },
      },
    });
    const runIds = works.flatMap(({ work_order_steps }) =>
      work_order_steps.flatMap(({ step_data_json: data }) =>
        jsonObject(data) && typeof data.laserExecutionId === 'string'
          ? [data.laserExecutionId]
          : [],
      ),
    );
    const runs = runIds.length
      ? await tx.laser_executions.findMany({
          where: { id: { in: runIds }, result: 'SUCCESS' },
        })
      : [];
    for (const work of works) {
      const engraving = readStoredEngraving(work.production_packages);
      if (!engraving) continue;
      const snapshot = work.production_packages?.placement_snapshot_json;
      const laser =
        jsonObject(snapshot) && jsonObject(snapshot.laser)
          ? snapshot.laser
          : undefined;
      const run = runs.find((row) =>
        work.work_order_steps.some(
          (step) =>
            step.id === row.work_order_step_id &&
            jsonObject(step.step_data_json) &&
            step.step_data_json.laserExecutionId === row.id,
        ),
      );
      const laserExecution: FinalQcLaserExecution | undefined = run && {
        executionId: run.id,
        result: run.result,
        executedAt: (run.completed_at ?? run.started_at).toISOString(),
        measuredDepthMm: run.measured_depth_mm?.toNumber(),
        depthMeasurementMethod: run.depth_measurement_method ?? undefined,
        expectedDepthMm: finiteNumber(laser?.expectedDepthMm),
        depthToleranceMm: finiteNumber(laser?.depthToleranceMm),
        machineCode: run.machine_code ?? undefined,
      };
      evidence.set(work.id, {
        engraving,
        ...(laserExecution && { laserExecution }),
      });
    }
    return evidence;
  }

  async findDispositionTarget(qcResultId: string): Promise<FinalQcTarget> {
    const source = await this.prisma.qc_results.findUnique({
      where: { id: qcResultId },
      include: {
        work_orders: {
          include: {
            production_packages: {
              include: { design_locks: true },
            },
          },
        },
      },
    });
    if (!source) throw new NotFoundException('Final QC result not found');
    const work = source.work_orders;
    const pkg = work?.production_packages;
    const lock = pkg?.design_locks;
    if (
      source.qc_type !== 'FINAL' ||
      source.claim_id ||
      source.result !== 'FAIL' ||
      !work ||
      work.claim_id ||
      work.status !== 'COMPLETED' ||
      work.production_attempt_id !== source.production_attempt_id ||
      work.ring_item_id !== source.ring_item_id ||
      !pkg ||
      pkg.status !== 'CURRENT' ||
      pkg.ring_item_id !== source.ring_item_id ||
      !lock ||
      lock.status !== 'ACTIVE' ||
      lock.order_id !== work.order_id
    ) {
      throw new ConflictException(
        'Only a failed Final QC on a locked production Work Order permits disposition',
      );
    }
    return {
      attemptId: source.production_attempt_id,
      orderId: lock.order_id,
      finalConfirmationId: lock.final_confirmation_id,
      ringItemId: source.ring_item_id,
      ringItemVersionId: pkg.ring_item_version_id,
    };
  }

  async resolveHandoverException(
    input: ResolveHandoverInput,
  ): Promise<ResolveHandoverExceptionResponse> {
    const scoped = await this.prisma.production_exceptions.findUnique({
      where: { id: input.exceptionId },
      include: { work_orders: { select: { order_id: true } } },
    });
    if (scoped?.exception_type !== HANDOVER_DAMAGE_EXCEPTION)
      throw new NotFoundException('Handover recovery exception not found');
    return this.prisma.$transaction(async (tx) => {
      const orderId = scoped.work_orders.order_id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('production-lock:' || ${orderId}::uuid::text, 0))`;
      await this.lockAttempt(tx, scoped.production_attempt_id);
      const entry = await tx.production_exceptions.findUniqueOrThrow({
        where: { id: input.exceptionId },
      });
      const event = await tx.fulfillment_events.findFirst({
        where: {
          order_id: orderId,
          event_type: HANDOVER_DAMAGE_EXCEPTION,
          payload_json: {
            path: ['targets'],
            array_contains: [{ exceptionId: input.exceptionId }],
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      });
      const recovery = event && readHandoverRecoveryPayload(event.payload_json);
      const item = recovery?.targets.find(
        (target) => target.exceptionId === input.exceptionId,
      );
      if (!event || !recovery || !item)
        throw new ConflictException(
          'Production exception is missing its handover report',
        );
      if (entry.requested_by_user_id === input.managerId)
        throw new ForbiddenException(
          'The reporter cannot approve the recovery',
        );
      const key = 'handover-recovery-decision:' + input.requestId;
      const prior = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      const command = {
        recoveryId: event.id,
        exceptionId: entry.id,
        decision: input.decision,
        reason: input.reason,
        managerId: input.managerId,
        stepId: input.stepId ?? null,
      };
      if (prior) {
        const details = prior.payload_json;
        if (
          !details ||
          typeof details !== 'object' ||
          Array.isArray(details) ||
          Object.entries(command).some(
            ([field, value]) => details[field] !== value,
          )
        )
          throw new ConflictException(
            'The recovery request has different data',
          );
        const work =
          typeof details.workOrderId === 'string'
            ? await tx.work_orders.findUnique({
                where: { id: details.workOrderId },
                select: { id: true, status: true },
              })
            : undefined;
        return {
          exceptionId: entry.id,
          decision: input.decision,
          recoveryId: event.id,
          ringItemId: item.ringItemId,
          sourceAttemptId: entry.production_attempt_id,
          workOrderId: work?.id,
          workOrderStatus: work?.status,
        };
      }
      if (event.processed_at || entry.status !== 'PENDING')
        throw new ConflictException(
          'The handover exception has already been decided',
        );
      // A dispatch recovery waits for the package to come back to the Store;
      // a pickup recovery was found at the Store counter and never left it.
      if (recovery.source === 'DISPATCH') {
        const [receipt, delivery] = await Promise.all([
          tx.fulfillment_events.findFirst({
            where: {
              delivery_id: recovery.deliveryId,
              event_type: 'STORE_RETURN_RECEIVE',
              payload_json: { path: ['tripId'], equals: recovery.tripId },
            },
            select: { id: true },
          }),
          tx.deliveries.findUnique({
            where: { id: recovery.deliveryId },
            select: { status: true, handover_record_id: true },
          }),
        ]);
        if (
          !receipt ||
          delivery?.status !== 'RETURNED_TO_STORE' ||
          delivery.handover_record_id
        )
          throw new ConflictException(
            'Store must receive and inspect the package before a recovery decision',
          );
      }
      const target: FinalQcTarget = {
        orderId,
        finalConfirmationId: recovery.finalConfirmationId,
        attemptId: entry.production_attempt_id,
        ringItemId: item.ringItemId,
        ringItemVersionId: item.ringItemVersionId,
      };
      const candidate = await this.getCandidate(tx, target.attemptId, target);
      if (
        candidate.qc_id !== item.priorQcId ||
        candidate.qc_result !== 'PASS' ||
        candidate.qc_count !== 1 ||
        !candidate.qc_matches_ring ||
        candidate.qc_disposition !== null ||
        candidate.work_order_id !== entry.work_order_id ||
        candidate.attempt_status !== 'COMPLETED'
      )
        throw new ConflictException(
          'The current Final QC or ring version changed',
        );
      const source = await tx.work_orders.findUniqueOrThrow({
        where: { id: entry.work_order_id },
      });
      let work: { id: string; status: string } | undefined;
      if (input.decision === 'REWORK') {
        const [selected] = await this.eligibleSteps(
          tx,
          candidate.work_order_path,
          input.stepId,
        );
        if (!selected)
          throw new ConflictException(
            'The completed step cannot be reworked without materials',
          );
        const { step, snapshot } = selected;
        work = await tx.work_orders.create({
          data: {
            work_order_no: REWORK_NUMBER_PREFIX + entry.id,
            order_id: orderId,
            ring_item_id: item.ringItemId,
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
                  rework: {
                    sourceStepId: step.id,
                    reason: input.reason,
                    handoverRecoveryId: event.id,
                  },
                },
              },
            },
          },
          select: { id: true, status: true },
        });
        await tx.production_attempts.update({
          where: { id: target.attemptId },
          data: { status: 'AWAITING_QC', completed_at: null },
        });
      }
      const now = new Date();
      await tx.production_exceptions.update({
        where: { id: entry.id },
        data: {
          status: 'RESOLVED',
          work_order_step_id: input.stepId,
          reviewed_by_user_id: input.managerId,
          reviewed_at: now,
          resolved_at: now,
          resolution_note: input.reason,
        },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: orderId,
          delivery_id:
            recovery.source === 'DISPATCH' ? recovery.deliveryId : null,
          event_type: 'HANDOVER_RECOVERY_DECIDED',
          dedupe_key: key,
          processed_at: now,
          payload_json: { ...command, workOrderId: work?.id ?? null },
        },
      });
      await tx.fulfillment_events.createMany({
        data: [
          'HANDOVER_RECOVERY_FINISH',
          ...(work ? ['HANDOVER_RECOVERY_BEGIN'] : []),
        ].map((eventType) => ({
          order_id: orderId,
          event_type: eventType,
          dedupe_key: eventType + ':' + event.id,
          due_at: now,
          payload_json: {
            recoveryId: event.id,
            finalConfirmationId: recovery.finalConfirmationId,
          },
        })),
        skipDuplicates: true,
      });
      return {
        exceptionId: entry.id,
        decision: input.decision,
        recoveryId: event.id,
        ringItemId: item.ringItemId,
        sourceAttemptId: entry.production_attempt_id,
        workOrderId: work?.id,
        workOrderStatus: work?.status,
      };
    });
  }

  async isHandoverRecoveryRing(target: FinalQcTarget) {
    const active = await activeHandoverRecovery(this.prisma, target.orderId);
    const scope = active && readHandoverRecoveryPayload(active.payload_json);
    const item = scope?.targets.find(
      (ring) =>
        ring.ringItemId === target.ringItemId &&
        ring.ringItemVersionId === target.ringItemVersionId,
    );
    if (scope?.finalConfirmationId !== target.finalConfirmationId || !item)
      return false;
    return Boolean(
      await this.prisma.production_exceptions.findFirst({
        where: {
          id: item.exceptionId,
          production_attempt_id: target.attemptId,
          status: 'RESOLVED',
          work_order_step_id: { not: null },
        },
        select: { id: true },
      }),
    );
  }

  async acknowledgeHandoverRecovery(orderId: string, recoveryId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      const current = await activeHandoverRecovery(tx, orderId);
      if (current?.id !== recoveryId) return;
      const now = new Date();
      await tx.fulfillment_events.update({
        where: { id: recoveryId },
        data: { processed_at: now },
      });
      await tx.fulfillment_events.updateMany({
        where: {
          order_id: orderId,
          dedupe_key: 'HANDOVER_RECOVERY_FINISH:' + recoveryId,
          processed_at: null,
        },
        data: { processed_at: now },
      });
    });
  }

  async findScrapTarget(exceptionId: string): Promise<FinalQcTarget> {
    const entry = await this.prisma.production_exceptions.findUnique({
      where: { id: exceptionId },
      select: { exception_type: true, status: true },
    });
    if (!entry) throw new NotFoundException('Scrap exception not found');
    if (
      entry.exception_type !== SCRAP_EXCEPTION_TYPE ||
      entry.status !== 'RESOLVED'
    )
      throw new ConflictException(
        'The scrap exception must have verified write-offs',
      );
    return this.findDispositionTarget(exceptionId);
  }

  beginScrapRecovery(
    input: ResolveScrapInput,
    target: FinalQcTarget,
    sourceWorkOrderId: string,
    canCreate: boolean,
  ): Promise<ScrapRecovery> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${target.orderId}::uuid::text, 0))`;
      await this.lockAttempt(tx, target.attemptId);
      const entry = await tx.production_exceptions.findUniqueOrThrow({
        where: { id: input.exceptionId },
      });
      const proof = this.scrapDecision(entry);
      const qc = await tx.qc_results.findUnique({
        where: { id: input.exceptionId },
      });
      const parent = await tx.production_attempts.findUnique({
        where: { id: target.attemptId },
      });
      if (
        entry.exception_type !== SCRAP_EXCEPTION_TYPE ||
        !proof.completedAt ||
        !proof.writeOffs?.length ||
        entry.production_attempt_id !== target.attemptId ||
        parent?.status !== 'SCRAPPED' ||
        parent.claim_id ||
        parent.ring_item_id !== target.ringItemId ||
        qc?.work_order_id !== entry.work_order_id ||
        qc.production_attempt_id !== target.attemptId ||
        qc.ring_item_id !== target.ringItemId ||
        qc.claim_id ||
        qc.qc_type !== 'FINAL' ||
        qc.result !== 'FAIL' ||
        qc.disposition !== 'SCRAP'
      )
        throw new ConflictException(
          'The failed Final QC does not have a completed scrap proof',
        );
      await this.assertRecoveryApprover(tx, target.attemptId, input.managerId);

      const scoped = {
        production_attempt_id: target.attemptId,
        work_order_id: entry.work_order_id,
        exception_type: POST_SCRAP_REMAKE,
      };
      const existing = await tx.production_exceptions.findFirst({
        where: scoped,
      });
      if (existing) {
        const saved = readRecovery(existing.resolution_note);
        const selection = saved.selections.at(-1);
        if (!selection || existing.reason !== input.reason)
          throw new ConflictException(
            'The scrap already has a different recovery decision',
          );
        if (existing.status === 'RESOLVED') {
          if (
            !saved.acceptedStones ||
            !sameResourceSelection(
              saved.acceptedStones,
              input.certifiedStoneDecisions,
            )
          )
            throw new ConflictException(
              'The remake materials have already been allocated',
            );
          const work = await tx.work_orders.findUnique({
            where: { work_order_no: REMAKE_NUMBER_PREFIX + input.exceptionId },
            select: {
              id: true,
              status: true,
              production_attempt_id: true,
              order_id: true,
              ring_item_id: true,
            },
          });
          if (
            !work ||
            work.production_attempt_id !== saved.newAttemptId ||
            work.order_id !== target.orderId ||
            work.ring_item_id !== target.ringItemId
          )
            throw new ConflictException(
              'The recovery Work Order does not match the scrapped ring',
            );
          return {
            recoveryId: existing.id,
            newAttemptId: saved.newAttemptId,
            managerId: selection.managerId,
            workOrder: { id: work.id, status: work.status },
            writeOffs: proof.writeOffs,
            approvedSelections: saved.selections.map(({ stones }) => stones),
          };
        }
        const latest = await tx.production_attempts.findFirst({
          where: {
            ring_item_id: target.ringItemId,
            claim_id: null,
            attempt_type: { in: ['ORIGINAL', 'REMAKE'] },
          },
          orderBy: { attempt_no: 'desc' },
          select: { id: true, status: true, parent_attempt_id: true },
        });
        if (
          !canCreate ||
          existing.status !== 'APPROVED' ||
          latest?.id !== saved.newAttemptId ||
          latest.status !== 'CREATED' ||
          latest.parent_attempt_id !== target.attemptId
        )
          throw new ConflictException(
            'The remake is no longer awaiting materials',
          );
        if (
          !sameResourceSelection(
            selection.stones,
            input.certifiedStoneDecisions,
          )
        ) {
          if (!saved.canReselect)
            throw new ConflictException(
              'Resolve the pending material decision before changing the selection',
            );
          saved.selections.push({
            managerId: input.managerId,
            approvedAt: new Date().toISOString(),
            stones: input.certifiedStoneDecisions,
          });
          saved.canReselect = false;
          await tx.production_exceptions.update({
            where: { id: existing.id },
            data: { resolution_note: JSON.stringify(saved) },
          });
        }
        return {
          recoveryId: existing.id,
          newAttemptId: saved.newAttemptId,
          managerId: existing.requested_by_user_id,
          writeOffs: proof.writeOffs,
          approvedSelections: saved.selections.map(({ stones }) => stones),
        };
      }

      const candidate = await this.getCandidate(tx, target.attemptId, target);
      if (
        !canCreate ||
        candidate.attempt_status !== 'SCRAPPED' ||
        candidate.qc_count !== 1 ||
        !candidate.qc_matches_ring ||
        candidate.qc_id !== input.exceptionId ||
        candidate.work_order_path?.[0] !== sourceWorkOrderId
      )
        throw new ConflictException(
          'The scrap is no longer current for remake',
        );
      const sourceMaterials = await this.scrapMaterials(tx, [
        sourceWorkOrderId,
      ]);
      const certified =
        sourceMaterials
          .get(sourceWorkOrderId)
          ?.filter((entry) => entry.kind === 'CERTIFIED_GEMSTONE') ?? [];
      if (
        certified.length !== input.certifiedStoneDecisions.length ||
        !certified.every((material) =>
          input.certifiedStoneDecisions.some(
            (stone) =>
              stone.sourceAllocationId === material.allocationId &&
              (stone.action === 'REPLACE_EQUIVALENT') ===
                proof.writeOffs?.some(
                  (movement) => movement.allocationId === material.allocationId,
                ),
          ),
        )
      )
        throw new ConflictException(
          'The selected stones do not match the scrapped Work Order',
        );
      const remake = await tx.production_attempts.create({
        data: {
          ring_item_id: target.ringItemId,
          parent_attempt_id: target.attemptId,
          attempt_no: parent.attempt_no + 1,
          attempt_type: 'REMAKE',
          reason: input.reason,
          created_by_user_id: input.managerId,
        },
        select: { id: true },
      });
      const now = new Date();
      const recovery = await tx.production_exceptions.create({
        data: {
          ...scoped,
          reason: input.reason,
          status: 'APPROVED',
          requested_by_user_id: input.managerId,
          reviewed_by_user_id: input.managerId,
          reviewed_at: now,
          resolution_note: JSON.stringify({
            version: 1,
            newAttemptId: remake.id,
            canReselect: false,
            selections: [
              {
                managerId: input.managerId,
                approvedAt: now.toISOString(),
                stones: input.certifiedStoneDecisions,
              },
            ],
          } satisfies StoredRecovery),
        },
        select: { id: true },
      });
      return {
        recoveryId: recovery.id,
        newAttemptId: remake.id,
        managerId: input.managerId,
        writeOffs: proof.writeOffs,
        approvedSelections: [input.certifiedStoneDecisions],
      };
    });
  }

  async allowRecoveryReselection(
    recoveryId: string,
    selection: CertifiedStoneDecision[],
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.production_exceptions.findUniqueOrThrow({
        where: { id: recoveryId },
      });
      await this.lockAttempt(tx, row.production_attempt_id);
      const current = await tx.production_exceptions.findUniqueOrThrow({
        where: { id: recoveryId },
      });
      if (current.status !== 'APPROVED') return;
      const stored = readRecovery(current.resolution_note);
      const approved = stored.selections.at(-1);
      if (!approved || !sameResourceSelection(approved.stones, selection))
        return;
      await tx.production_exceptions.updateMany({
        where: { id: recoveryId, status: 'APPROVED' },
        data: {
          resolution_note: JSON.stringify({ ...stored, canReselect: true }),
        },
      });
    });
  }

  private async assertRecoveryApprover(
    tx: Prisma.TransactionClient,
    attemptId: string,
    managerId: string,
  ) {
    const work = { production_attempt_id: attemptId };
    const [assigned, performed] = await Promise.all([
      tx.work_order_assignments.findFirst({
        where: { work_orders: work, jeweler_user_id: managerId },
        select: { id: true },
      }),
      tx.work_order_steps.findFirst({
        where: { work_orders: work, performed_by_user_id: managerId },
        select: { id: true },
      }),
    ]);
    if (assigned || performed)
      throw new ConflictException(
        'Recovery approval must be independent of production',
      );
  }

  async listQcResults(attemptId: string) {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { id: true, claim_id: true },
    });
    if (!attempt) throw new NotFoundException('Production attempt not found');
    // 08: claim work is reviewed by after-sales QC of that claim (recordClaimQc); an original-order
    // attempt keeps its Final QC results.
    const rows = await this.prisma.qc_results.findMany({
      where: {
        production_attempt_id: attemptId,
        claim_id: attempt.claim_id,
        qc_type: attempt.claim_id ? 'AFTER_SALES' : 'FINAL',
      },
      orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
    });
    const reworks = await this.prisma.work_orders.findMany({
      where: {
        production_attempt_id: attemptId,
        work_order_no: { in: rows.map((row) => REWORK_NUMBER_PREFIX + row.id) },
      },
      select: {
        work_order_no: true,
        work_order_steps: { select: { step_snapshot_json: true }, take: 1 },
      },
    });
    const notes = new Map(
      reworks.map((work) => {
        const snapshot = work.work_order_steps[0]?.step_snapshot_json;
        const rework =
          snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
            ? snapshot.rework
            : undefined;
        const note =
          rework &&
          typeof rework === 'object' &&
          !Array.isArray(rework) &&
          typeof rework.evidenceNote === 'string'
            ? rework.evidenceNote
            : undefined;
        return [work.work_order_no, note] as const;
      }),
    );
    return rows.map((row) => {
      const all = row.checklist_json;
      const checklist =
        all && typeof all === 'object' && !Array.isArray(all) ? all : {};
      return {
        qcResultId: row.id,
        workOrderId: row.work_order_id ?? '',
        result: row.result,
        checklist: {
          design: checklist.design === true,
          gemstone: checklist.gemstone === true,
          size: checklist.size === true,
          finishing: checklist.finishing === true,
          safety: checklist.safety === true,
          // Only FP/SW rings record it; NONE rings leave it out.
          ...(typeof checklist.engraving === 'boolean' && {
            engraving: checklist.engraving,
          }),
        },
        notes: row.notes ?? undefined,
        inspectedAt: row.inspected_at.toISOString(),
        disposition: row.disposition ?? undefined,
        reviewerId: row.reviewer_user_id,
        evidence: readStoredQcEvidence(checklist),
        reworkEvidenceNote: notes.get(REWORK_NUMBER_PREFIX + row.id),
      };
    });
  }

  async assertCanUploadEvidence(target: FinalQcTarget, reviewerId: string) {
    const candidate = await this.getCandidate(
      this.prisma,
      target.attemptId,
      target,
    );
    if (
      candidate.attempt_status !== 'AWAITING_QC' ||
      candidate.work_order_status !== 'COMPLETED' ||
      candidate.qc_count
    ) {
      throw new ConflictException(
        'Production attempt is not awaiting new Final QC',
      );
    }
    await this.assertIndependentReviewer(
      this.prisma,
      candidate.work_order_path,
      reviewerId,
    );
  }

  private async assertIndependentReviewer(
    tx: Prisma.TransactionClient,
    pathIds: string[],
    reviewerId: string,
  ) {
    const lineage = { in: pathIds };
    const [assigned, performed] = await Promise.all([
      tx.work_order_assignments.findFirst({
        where: { work_order_id: lineage, jeweler_user_id: reviewerId },
        select: { id: true },
      }),
      tx.work_order_steps.findFirst({
        where: { work_order_id: lineage, performed_by_user_id: reviewerId },
        select: { id: true },
      }),
    ]);
    if (assigned || performed)
      throw new ConflictException(
        'Final QC reviewer must be independent of production',
      );
  }

  async claimTarget(attemptId: string, reviewerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const work = await tx.work_orders.findFirst({
        where: { production_attempt_id: attemptId, claim_id: { not: null } },
        orderBy: { created_at: 'desc' },
        include: {
          claims: true,
          work_order_steps: { orderBy: { sequence_no: 'asc' }, take: 1 },
        },
      });
      if (!work?.claim_id) return undefined;
      if (work.status !== 'COMPLETED' || !work.claims)
        throw new ConflictException('Work Order is not ready for QC');
      await this.assertIndependentReviewer(tx, [work.id], reviewerId);
      const snapshot = work.work_order_steps[0]?.step_snapshot_json;
      const requestedSize =
        snapshot &&
        typeof snapshot === 'object' &&
        !Array.isArray(snapshot) &&
        typeof snapshot.requestedSize === 'number'
          ? snapshot.requestedSize
          : undefined;
      // C-12 / Q10: claim work re-engraves only when it planned LASER_ENGRAVE (REMAKE or
      // RE_ENGRAVING on a FINGERPRINT / SOUNDWAVE ring); only then QC must check the engraving.
      const laserSteps = await tx.work_order_steps.count({
        where: { work_order_id: work.id, step_code: 'LASER_ENGRAVE' },
      });
      const pkg = work.production_package_id
        ? await tx.production_packages.findUnique({
            where: { id: work.production_package_id },
            select: {
              laser_svg_asset_key: true,
              placement_snapshot_json: true,
              mapping_version: true,
            },
          })
        : null;
      return {
        requestedSize,
        engraved: laserSteps > 0 && !!readStoredEngraving(pkg),
        claimId: work.claim_id,
        workOrderId: work.id,
        paidService: work.claims.processing_status === 'WAITING_SERVICE_QUOTE',
      };
    });
  }

  recordClaimQc(claimId: string, requestId: string, input: RecordFinalQcInput) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims WHERE id = ${claimId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM production.production_attempts WHERE id = ${input.attemptId}::uuid FOR UPDATE`;
      const existing = await tx.qc_results.findUnique({
        where: { id: requestId },
      });
      const fingerprint = JSON.stringify({
        claimId,
        attemptId: input.attemptId,
        workOrderId: input.workOrderId,
        reviewer: input.reviewerId,
        result: input.result,
        checklist: input.checklist,
        notes: input.notes,
        measuredSizeBefore: input.measuredSizeBefore,
        measuredSizeAfter: input.measuredSizeAfter,
        evidenceIds: (input.evidence ?? []).map((photo) => photo.evidenceId),
      });
      if (existing) {
        const data = existing.checklist_json;
        if (
          existing.claim_id !== claimId ||
          existing.reviewer_user_id !== input.reviewerId ||
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          data.inputFingerprint !== fingerprint
        ) {
          throw new ConflictException(
            'QC request identifier has already been used',
          );
        }
        return existing.id;
      }
      const work = await tx.work_orders.findFirst({
        where: {
          id: input.workOrderId,
          claim_id: claimId,
          production_attempt_id: input.attemptId,
          status: 'COMPLETED',
          production_attempts: { status: 'AWAITING_QC' },
          claims: { status: 'RESOLUTION_IN_PROGRESS' },
        },
      });
      if (!work)
        throw new ConflictException(
          'Current claim work is not ready for review',
        );
      const lastCustody = await tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: [{ handoff_at: 'desc' }, { id: 'desc' }],
        select: { to_holder_type: true },
      });
      if (lastCustody?.to_holder_type !== 'STORE')
        throw new ConflictException('Store custody is required for QC');
      await this.assertIndependentReviewer(tx, [work.id], input.reviewerId);
      const now = new Date();
      const pass = input.result === 'PASS';
      const qc = await tx.qc_results.create({
        data: {
          id: requestId,
          claim_id: claimId,
          production_attempt_id: input.attemptId,
          work_order_id: work.id,
          ring_item_id: work.ring_item_id,
          reviewer_user_id: input.reviewerId,
          result: input.result,
          qc_type: 'AFTER_SALES',
          notes: input.notes,
          checklist_json: {
            ...input.checklist,
            inputFingerprint: fingerprint,
            ...(input.measuredSizeBefore !== undefined && {
              measuredSizeBefore: input.measuredSizeBefore,
            }),
            ...(input.measuredSizeAfter !== undefined && {
              measuredSizeAfter: input.measuredSizeAfter,
            }),
            evidence: (input.evidence ?? []).map((photo) => ({ ...photo })),
          },
        },
      });
      await tx.production_attempts.update({
        where: { id: input.attemptId },
        data: { status: pass ? 'COMPLETED' : 'FAILED', completed_at: now },
      });
      const status = pass ? 'READY_FOR_RETURN' : 'DECISION_PENDING';
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status,
          updated_at: now,
          processing_status: pass ? 'QC_PASSED' : 'QC_FAILED',
        },
      });
      await tx.claim_events.create({
        data: {
          claim_id: claimId,
          event_type: 'STATUS_CHANGED',
          decision_code: pass ? 'AFTER_SALES_QC_PASS' : 'AFTER_SALES_QC_FAIL',
          from_status: 'RESOLUTION_IN_PROGRESS',
          to_status: status,
          actor_user_id: input.reviewerId,
          occurred_at: now,
          metadata_json: { qcResultId: qc.id, workOrderId: work.id },
        },
      });
      if (pass)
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
      return qc.id;
    });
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
          JSON.stringify(
            readStoredQcEvidence(checklist).map(({ evidenceId, checksum }) => [
              evidenceId,
              checksum,
            ]),
          ) !==
            JSON.stringify(
              (input.evidence ?? []).map(({ evidenceId, checksum }) => [
                evidenceId,
                checksum,
              ]),
            ) ||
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
      await this.assertIndependentReviewer(
        tx,
        candidate.work_order_path,
        input.reviewerId,
      );

      const qc = await tx.qc_results.create({
        data: {
          ring_item_id: target.ringItemId,
          work_order_id: candidate.work_order_id,
          production_attempt_id: target.attemptId,
          reviewer_user_id: input.reviewerId,
          result: input.result,
          checklist_json: {
            ...input.checklist,
            ...(input.evidence?.length
              ? { evidence: input.evidence.map((item) => ({ ...item })) }
              : {}),
          },
          notes: input.notes,
        },
        select: { id: true },
      });
      if (input.result === 'PASS') {
        const recovery = await activeHandoverRecovery(tx, target.orderId);
        if (recovery)
          await tx.fulfillment_events.updateMany({
            where: {
              dedupe_key: 'HANDOVER_RECOVERY_FINISH:' + recovery.id,
              processed_at: null,
            },
            data: { due_at: new Date() },
          });
        await tx.production_attempts.update({
          where: { id: target.attemptId },
          data: { status: 'COMPLETED', completed_at: new Date() },
        });
        await tx.fulfillment_events.createMany({
          data: ['PICKUP_READY_EMAIL', 'PICKUP_INVOICE_EMAIL'].map(
            (eventType) => ({
              order_id: target.orderId,
              event_type: eventType,
              dedupe_key: eventType + ':' + target.orderId,
              due_at: new Date(),
            }),
          ),
          skipDuplicates: true,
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
          decision.reason !== input.reason ||
          decision.evidenceNote !== input.evidenceNote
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
      const failed = await tx.qc_results.findUniqueOrThrow({
        where: { id: input.qcResultId },
        select: { checklist_json: true },
      });
      if (
        jsonObject(failed.checklist_json) &&
        failed.checklist_json.engraving === false
      )
        throw new ConflictException(ENGRAVING_REMAKE_ONLY);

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
                rework: {
                  sourceStepId: input.stepId,
                  reason: input.reason,
                  evidenceNote: input.evidenceNote,
                },
              },
            },
          },
        },
      });
      await tx.qc_results.update({
        where: { id: input.qcResultId },
        data: { disposition: 'REWORK' },
      });
      // Inbox notice to the jeweler of the failed Work Order (its ACTIVE assignment), committed with
      // the REWORK decision. No assignment: no notice (never broadcast to a role).
      const jeweler = await tx.work_order_assignments.findFirst({
        where: { work_order_id: source.id, status: 'ACTIVE' },
        select: { jeweler_user_id: true },
      });
      if (jeweler) {
        await queueProductionNotice(tx, {
          type: 'QC_REWORK_REQUIRED',
          orderId: target.orderId,
          dedupeKey: `QC_REWORK_REQUIRED:${input.qcResultId}`,
          jewelerUserId: jeweler.jeweler_user_id,
          workOrderId: source.id,
          workOrderNo: source.work_order_no,
        });
      }
      return this.dispositionResponse(input.qcResultId, work);
    });
  }

  async beginRemake(
    input: FinalQcDispositionInput,
    target: FinalQcTarget,
    sourceWorkOrderId: string,
    canCreate: boolean,
  ): Promise<RemakeDecision> {
    if (await this.isHandoverRecoveryRing(target))
      throw new ConflictException(
        'Remake is unavailable for handover recovery',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${target.orderId}::uuid::text, 0))`;
      await this.lockAttempt(tx, target.attemptId);
      const source = await tx.qc_results.findUnique({
        where: { id: input.qcResultId },
        include: { work_orders: { select: { production_package_id: true } } },
      });
      if (
        !source?.work_orders ||
        source.production_attempt_id !== target.attemptId ||
        source.ring_item_id !== target.ringItemId ||
        source.claim_id ||
        source.qc_type !== 'FINAL' ||
        source.result !== 'FAIL'
      )
        throw new ConflictException('Final QC is no longer open for remake');
      if (source.disposition === 'REMAKE') {
        return this.resumeRemake(
          tx,
          input,
          target,
          source.work_orders.production_package_id,
          canCreate,
        );
      }

      const candidate = await this.getCandidate(tx, target.attemptId, target);
      if (
        !canCreate ||
        candidate.attempt_status !== 'AWAITING_QC' ||
        candidate.work_order_status !== 'COMPLETED' ||
        candidate.work_order_path[0] !== sourceWorkOrderId ||
        candidate.qc_count !== 1 ||
        !candidate.qc_matches_ring ||
        candidate.qc_id !== source.id ||
        source.disposition !== null
      )
        throw new ConflictException('Final QC is no longer open for remake');

      const { _max } = await tx.production_attempts.aggregate({
        where: { ring_item_id: target.ringItemId },
        _max: { attempt_no: true },
      });
      const remake = await tx.production_attempts.create({
        data: {
          ring_item_id: target.ringItemId,
          parent_attempt_id: target.attemptId,
          attempt_no: (_max.attempt_no ?? 0) + 1,
          attempt_type: 'REMAKE',
          reason: input.reason,
          created_by_user_id: input.managerId,
        },
        select: { id: true },
      });
      await tx.production_attempts.update({
        where: { id: target.attemptId },
        data: { status: 'FAILED', completed_at: new Date() },
      });
      await tx.qc_results.update({
        where: { id: source.id },
        data: { disposition: 'REMAKE' },
      });
      return { newAttemptId: remake.id, managerId: input.managerId };
    });
  }

  private async resumeRemake(
    tx: Prisma.TransactionClient,
    input: FinalQcDispositionInput,
    target: FinalQcTarget,
    packageId: string | null,
    canCreate: boolean,
  ): Promise<RemakeDecision> {
    const children = await tx.production_attempts.findMany({
      where: {
        parent_attempt_id: target.attemptId,
        ring_item_id: target.ringItemId,
        attempt_type: 'REMAKE',
        claim_id: null,
      },
      take: 2,
    });
    const [remake] = children;
    if (
      !remake ||
      children.length !== 1 ||
      !remake.created_by_user_id ||
      remake.reason !== input.reason
    )
      throw new ConflictException(
        'Final QC already has a different remake decision',
      );

    const work = await tx.work_orders.findUnique({
      where: { work_order_no: REMAKE_NUMBER_PREFIX + input.qcResultId },
      select: {
        id: true,
        status: true,
        order_id: true,
        ring_item_id: true,
        claim_id: true,
        production_attempt_id: true,
        production_package_id: true,
      },
    });
    const result = {
      newAttemptId: remake.id,
      managerId: remake.created_by_user_id,
    };
    if (work) {
      if (
        work.claim_id ||
        work.production_attempt_id !== remake.id ||
        work.ring_item_id !== target.ringItemId ||
        work.order_id !== target.orderId ||
        !packageId ||
        work.production_package_id !== packageId
      )
        throw new ConflictException(
          'Stored Work Order does not match the remake decision',
        );
      return { ...result, workOrder: { id: work.id, status: work.status } };
    }

    const [current] = await tx.production_attempts.findMany({
      where: {
        ring_item_id: target.ringItemId,
        claim_id: null,
        attempt_type: { in: ['ORIGINAL', 'REMAKE'] },
      },
      orderBy: { attempt_no: 'desc' },
      take: 1,
      select: { id: true },
    });
    if (!canCreate || remake.status !== 'CREATED' || current?.id !== remake.id)
      throw new ConflictException('Remake is no longer awaiting materials');
    return result;
  }

  async beginScrap(
    input: ScrapFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<ScrapDecision> {
    if (await this.isHandoverRecoveryRing(target))
      throw new ConflictException('Scrap is unavailable for handover recovery');
    return this.prisma.$transaction(async (tx) => {
      await this.lockAttempt(tx, target.attemptId);
      const candidate = await this.getCandidate(tx, target.attemptId, target);
      this.requireScrapSource(candidate, input);
      if (candidate.qc_disposition === 'SCRAP') {
        const decision = await this.readScrap(
          tx,
          input,
          target,
          candidate.work_order_id,
        );
        const expectedStatus = decision.completedAt
          ? 'SCRAPPED'
          : 'AWAITING_QC';
        if (
          candidate.attempt_status !== expectedStatus ||
          (!decision.completedAt && !canCreate)
        )
          throw new ConflictException('Order is no longer eligible for scrap');
        return decision;
      }
      if (
        !canCreate ||
        candidate.attempt_status !== 'AWAITING_QC' ||
        candidate.qc_disposition !== null
      )
        throw new ConflictException('Final QC is no longer open for scrap');

      const rootId = candidate.work_order_path[0];
      const available =
        (await this.scrapMaterials(tx, [rootId])).get(rootId) ?? [];
      if (
        !input.materials.every((selected) => {
          const matches = available.filter(
            (item) => item.allocationId === selected.allocationId,
          );
          return (
            matches.length === 1 && matches[0].quantity >= selected.quantity
          );
        })
      )
        throw new ConflictException(
          'Selected material exceeds or differs from the consumed Work Order materials',
        );

      const entry = await tx.production_exceptions.create({
        data: {
          id: input.qcResultId,
          work_order_id: candidate.work_order_id,
          production_attempt_id: target.attemptId,
          exception_type: SCRAP_EXCEPTION_TYPE,
          reason: input.reason,
          requested_by_user_id: input.managerId,
          reviewed_by_user_id: input.managerId,
          reviewed_at: new Date(),
          status: 'APPROVED',
          resolution_note: this.scrapPayload(input),
        },
      });
      await tx.qc_results.update({
        where: { id: input.qcResultId },
        data: { disposition: 'SCRAP' },
      });
      return this.scrapDecision(entry);
    });
  }

  completeScrap(
    input: ScrapFinalQcInput,
    target: FinalQcTarget,
    writeOffs: ProductionWriteOffMovement[],
  ): Promise<ScrapDecision> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAttempt(tx, target.attemptId);
      const candidate = await this.getCandidate(tx, target.attemptId, target);
      this.requireScrapSource(candidate, input);
      if (candidate.qc_disposition !== 'SCRAP')
        throw new ConflictException('Final QC has no matching scrap decision');
      const decision = await this.readScrap(
        tx,
        input,
        target,
        candidate.work_order_id,
      );
      if (decision.completedAt && candidate.attempt_status === 'SCRAPPED')
        return decision;
      if (decision.completedAt || candidate.attempt_status !== 'AWAITING_QC')
        throw new ConflictException(
          'Production attempt is no longer awaiting scrap',
        );

      const now = new Date();
      const entry = await tx.production_exceptions.update({
        where: { id: input.qcResultId },
        data: {
          status: 'RESOLVED',
          resolved_at: now,
          resolution_note: this.scrapPayload(input, writeOffs),
        },
      });
      await tx.production_attempts.update({
        where: { id: target.attemptId },
        data: { status: 'SCRAPPED', completed_at: now },
      });
      return this.scrapDecision(entry);
    });
  }

  private requireScrapSource(candidate: Candidate, input: ScrapFinalQcInput) {
    if (
      candidate.qc_id !== input.qcResultId ||
      candidate.work_order_status !== 'COMPLETED' ||
      candidate.qc_count !== 1 ||
      !candidate.qc_matches_ring ||
      candidate.qc_result !== 'FAIL'
    )
      throw new ConflictException('Final QC is no longer current for scrap');
  }

  private async readScrap(
    tx: Prisma.TransactionClient,
    input: ScrapFinalQcInput,
    target: FinalQcTarget,
    workOrderId: string,
  ) {
    const entry = await tx.production_exceptions.findUnique({
      where: { id: input.qcResultId },
    });
    if (
      !entry ||
      entry.exception_type !== SCRAP_EXCEPTION_TYPE ||
      entry.production_attempt_id !== target.attemptId ||
      entry.work_order_id !== workOrderId
    )
      throw new ConflictException('No matching SCRAP decision');
    const decision = this.scrapDecision(entry);
    if (
      decision.reason !== input.reason ||
      decision.evidenceNote !== input.evidenceNote ||
      decision.materials.length !== input.materials.length ||
      !decision.materials.every(
        (item, index) =>
          item.allocationId === input.materials[index].allocationId &&
          item.quantity === input.materials[index].quantity,
      )
    )
      throw new ConflictException(
        'Final QC already has a different scrap decision',
      );
    return decision;
  }

  private scrapPayload(
    input: ScrapFinalQcInput,
    writeOffs?: ProductionWriteOffMovement[],
  ) {
    return JSON.stringify({
      version: 1,
      qcResultId: input.qcResultId,
      evidenceNote: input.evidenceNote,
      materials: input.materials,
      writeOffs,
    });
  }

  private scrapDecision(entry: ScrapRecord): ScrapDecision {
    let content: unknown;
    try {
      content = JSON.parse(entry.resolution_note ?? '');
    } catch (cause) {
      throw new ConflictException('Invalid SCRAP decision payload', { cause });
    }
    if (
      !content ||
      typeof content !== 'object' ||
      !('version' in content) ||
      content.version !== 1 ||
      !('qcResultId' in content) ||
      content.qcResultId !== entry.id ||
      !('evidenceNote' in content) ||
      typeof content.evidenceNote !== 'string' ||
      !('materials' in content) ||
      !Array.isArray(content.materials) ||
      !content.materials.length ||
      !content.materials.every(isWriteOffItem) ||
      !entry.reviewed_at
    )
      throw new ConflictException('Invalid SCRAP decision payload');
    const writeOffs = 'writeOffs' in content ? content.writeOffs : undefined;
    const complete = entry.status === 'RESOLVED';
    if (
      complete
        ? !entry.resolved_at ||
          !Array.isArray(writeOffs) ||
          !writeOffs.every(isWriteOffMovement) ||
          writeOffs.length !== content.materials.length ||
          !content.materials.every(
            (item, index) =>
              writeOffs[index].allocationId === item.allocationId &&
              writeOffs[index].quantity === item.quantity,
          )
        : entry.status !== 'APPROVED' ||
          entry.resolved_at ||
          writeOffs !== undefined
    )
      throw new ConflictException('Invalid SCRAP proof state');
    return {
      workOrderId: entry.work_order_id,
      workOrderStatus: 'COMPLETED',
      reason: entry.reason,
      evidenceNote: content.evidenceNote,
      materials: content.materials,
      decidedAt: entry.reviewed_at.toISOString(),
      completedAt: entry.resolved_at?.toISOString(),
      writeOffs:
        Array.isArray(writeOffs) && writeOffs.every(isWriteOffMovement)
          ? writeOffs
          : undefined,
    };
  }

  private async scrapMaterials(
    tx: Prisma.TransactionClient,
    workOrderIds: string[],
  ) {
    const steps = await tx.work_order_steps.findMany({
      where: {
        work_order_id: { in: workOrderIds },
        status: 'COMPLETED',
        result: 'SUCCESS',
      },
      select: { work_order_id: true, step_code: true, step_data_json: true },
      orderBy: { sequence_no: 'asc' },
    });
    const materials = new Map<string, FinalQcScrapEligibleMaterial[]>();
    for (const step of steps) {
      const data = step.step_data_json;
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Array.isArray(data.allocations)
      )
        continue;
      const entries = materials.get(step.work_order_id) ?? [];
      for (const item of data.allocations) {
        if (
          isWriteOffItem(item) &&
          'kind' in item &&
          typeof item.kind === 'string'
        ) {
          entries.push({
            allocationId: item.allocationId,
            quantity: item.quantity,
            kind: item.kind,
            stepCode: step.step_code,
          });
        }
      }
      materials.set(step.work_order_id, entries);
    }
    return materials;
  }

  async getProof(
    orderId: string,
    finalConfirmationId: string,
    recoveryId?: string,
    purpose?: 'BEGIN_HANDOVER_RECOVERY',
  ): Promise<GetOrderFinalQcProofResponse> {
    const recovery = await activeHandoverRecovery(this.prisma, orderId);
    const stored =
      recovery && readHandoverRecoveryPayload(recovery.payload_json);
    const scope =
      stored?.finalConfirmationId === finalConfirmationId ? stored : undefined;
    if (purpose === 'BEGIN_HANDOVER_RECOVERY') {
      if (!recovery || !scope || recoveryId !== recovery.id)
        return { ready: false };
      const approvals = await this.prisma.production_exceptions.count({
        where: {
          id: {
            in: scope?.targets.map(({ exceptionId }) => exceptionId) ?? [],
          },
          exception_type: HANDOVER_DAMAGE_EXCEPTION,
          status: 'RESOLVED',
          work_order_step_id: { not: null },
        },
      });
      return {
        ready: false,
        recoveryId: recovery.id,
        recoveryApproved: approvals > 0,
      };
    }
    if (
      recovery ? !scope || recoveryId !== recovery.id : recoveryId !== undefined
    )
      return { ready: false, ...(recovery && { recoveryId: recovery.id }) };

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

    if (recovery && scope) {
      const outcomes = await this.prisma.production_exceptions.findMany({
        where: {
          id: { in: scope.targets.map(({ exceptionId }) => exceptionId) },
          exception_type: HANDOVER_DAMAGE_EXCEPTION,
          status: 'RESOLVED',
        },
      });
      for (const target of scope.targets) {
        const item = items.find(
          ({ ringItemId, ringItemVersionId }) =>
            ringItemId === target.ringItemId &&
            ringItemVersionId === target.ringItemVersionId,
        );
        const resolution = outcomes.find(({ id }) => id === target.exceptionId);
        if (!item || !resolution)
          return { ready: false, recoveryId: recovery.id };
        if (resolution.work_order_step_id) {
          const source = await this.prisma.work_orders.findUnique({
            where: { work_order_no: REWORK_NUMBER_PREFIX + resolution.id },
            select: { id: true, production_attempt_id: true },
          });
          const candidate = candidates.find(
            ({ ring_item_id }) => ring_item_id === item.ringItemId,
          );
          if (
            !source ||
            item.qcResultId === target.priorQcId ||
            !candidate?.work_order_path?.includes(source.id) ||
            candidate.attempt_id !== source.production_attempt_id
          )
            return { ready: false, recoveryId: recovery.id };
        } else if (item.qcResultId !== target.priorQcId)
          return { ready: false, recoveryId: recovery.id };
      }
      const stillActive = await activeHandoverRecovery(this.prisma, orderId);
      if (stillActive?.id !== recovery.id) return { ready: false };
    }
    const roots = candidates.flatMap(
      (candidate) => candidate.work_order_path?.[0] ?? [],
    );
    const gemstoneSteps = await this.prisma.work_order_steps.findMany({
      where: {
        work_order_id: { in: roots },
        step_code: 'GEMSTONE_SETTING',
        status: 'COMPLETED',
      },
      select: {
        work_order_id: true,
        step_snapshot_json: true,
        step_data_json: true,
      },
    });
    return {
      ready: true,
      recoveryId: recovery?.id,
      lockId,
      items: items.map((item, index) => {
        const step = gemstoneSteps.find(
          (value) =>
            value.work_order_id === candidates[index].work_order_path?.[0],
        );
        return {
          ...item,
          replacementCertificates: this.replacementCertificates(step),
        };
      }),
    };
  }

  private replacementCertificates(step?: {
    step_snapshot_json: Prisma.JsonValue;
    step_data_json: Prisma.JsonValue;
  }): ReplacementCertificate[] | undefined {
    const snapshot = step?.step_snapshot_json;
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      snapshot.certifiedRecoveries === undefined
    )
      return undefined;
    const recoveries = snapshot.certifiedRecoveries;
    const data = step.step_data_json;
    if (
      !Array.isArray(recoveries) ||
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      !Array.isArray(data.allocations)
    )
      throw new ConflictException(
        'Certified gemstone usage proof is incomplete',
      );
    const consumed = data.allocations;
    return recoveries.flatMap((row): ReplacementCertificate[] => {
      if (
        !row ||
        typeof row !== 'object' ||
        Array.isArray(row) ||
        typeof row.allocationId !== 'string' ||
        typeof row.gemstoneSlotId !== 'string' ||
        typeof row.lockedGemstoneId !== 'string' ||
        typeof row.certifiedGemstoneId !== 'string' ||
        typeof row.lockedCertificateProvider !== 'string' ||
        typeof row.lockedCertificateNumber !== 'string' ||
        typeof row.certificateProvider !== 'string' ||
        typeof row.certificateNumber !== 'string' ||
        !consumed.some(
          (allocation) =>
            !!allocation &&
            typeof allocation === 'object' &&
            !Array.isArray(allocation) &&
            allocation.allocationId === row.allocationId &&
            allocation.certifiedGemstoneId === row.certifiedGemstoneId,
        )
      )
        throw new ConflictException(
          'Certified gemstone usage proof is incomplete',
        );
      return row.lockedGemstoneId === row.certifiedGemstoneId
        ? []
        : [
            {
              gemstoneSlotId: row.gemstoneSlotId,
              lockedCertificateProvider: row.lockedCertificateProvider,
              lockedCertificateNumber: row.lockedCertificateNumber,
              certificateProvider: row.certificateProvider,
              certificateNumber: row.certificateNumber,
            },
          ];
    });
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
