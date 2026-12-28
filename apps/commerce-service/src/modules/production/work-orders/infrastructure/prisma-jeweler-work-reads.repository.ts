import { Injectable, NotFoundException } from '@nestjs/common';
import { failedCriteriaOf } from '../application/jeweler-work-state';
import { readStoredQcEvidence } from '../../final-qc/application/final-qc-evidence.use-case';
import { isUUID } from 'class-validator';
import type {
  ProductionIncident,
  WorkOrderHistoryLink,
  WorkOrderHistoryQcSummary,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  markContinuable,
  type PlannedMaterial,
} from '../application/jeweler-work-readback';
import type {
  HistoryItemRecord,
  JewelerWorkReadsRepository,
  ListHistoryRecord,
  HistoryDetailRecord,
  WorkOrderMaterialScope,
} from '../application/jeweler-work-reads.repository';
import {
  ASSIGNED_WORK_SCOPE,
  claimServiceCodesOf,
  INCIDENTS,
  lockedPackageType,
  REMAKE_NUMBER_PREFIX,
  REWORK_NUMBER_PREFIX,
  workTypeOf,
} from './prisma-work-order.repository';
import { readStepMaterials } from './work-order-snapshots';

/** The jeweler's own assignments that history may show. */
const HISTORY_ASSIGNMENTS = ['ACTIVE', 'ENDED'];
const MATERIAL_SHORTAGE = 'MATERIAL_SHORTAGE';

function historySelect(jewelerId: string) {
  return {
    id: true,
    work_order_no: true,
    order_id: true,
    claim_id: true,
    ring_item_id: true,
    production_attempt_id: true,
    status: true,
    completed_at: true,
    created_at: true,
    production_attempts: {
      select: { attempt_no: true, attempt_type: true, parent_attempt_id: true },
    },
    production_packages: {
      select: {
        ring_item_version_id: true,
        laser_svg_asset_key: true,
        placement_snapshot_json: true,
      },
    },
    work_order_assignments: {
      where: {
        jeweler_user_id: jewelerId,
        status: { in: HISTORY_ASSIGNMENTS },
      },
      orderBy: [{ assigned_at: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        status: true,
        assigned_at: true,
        unassigned_at: true,
      },
    },
    work_order_steps: {
      where: {
        performed_by_user_id: jewelerId,
        status: 'COMPLETED',
        completed_at: { not: null },
      },
      orderBy: { sequence_no: 'asc' },
      select: {
        id: true,
        step_code: true,
        step_name: true,
        sequence_no: true,
        completed_at: true,
        result: true,
        note: true,
      },
    },
  } as const satisfies Prisma.work_ordersSelect;
}
type HistoryRow = Prisma.work_ordersGetPayload<{
  select: ReturnType<typeof historySelect>;
}>;

const LINK_SELECT = {
  id: true,
  work_order_no: true,
  claim_id: true,
  production_attempt_id: true,
  created_at: true,
  production_attempts: { select: { attempt_no: true, attempt_type: true } },
} as const satisfies Prisma.work_ordersSelect;
type LinkRow = Prisma.work_ordersGetPayload<{ select: typeof LINK_SELECT }>;

const QC_SUMMARY_SELECT = {
  id: true,
  work_order_id: true,
  production_attempt_id: true,
  qc_type: true,
  result: true,
  disposition: true,
  inspected_at: true,
} as const satisfies Prisma.qc_resultsSelect;
type QcSummaryRow = Prisma.qc_resultsGetPayload<{
  select: typeof QC_SUMMARY_SELECT;
}>;

/**
 * J-BE-06: the latest QC of the Work Order the jeweler may see. Round = position among the QC
 * results of the attempt (as in the history detail); `results` may hold other attempts too.
 */
function qcSummaryOf(
  row: { id: string; production_attempt_id: string },
  results: readonly Pick<
    QcSummaryRow,
    | 'id'
    | 'work_order_id'
    | 'production_attempt_id'
    | 'qc_type'
    | 'result'
    | 'disposition'
    | 'inspected_at'
  >[],
  visible: (at: Date) => boolean,
): WorkOrderHistoryQcSummary | undefined {
  const attempt = results.filter(
    (qc) => qc.production_attempt_id === row.production_attempt_id,
  );
  let summary: WorkOrderHistoryQcSummary | undefined;
  attempt.forEach((qc, index) => {
    if (qc.work_order_id !== row.id || !visible(qc.inspected_at)) return;
    summary = {
      qcResultId: qc.id,
      round: index + 1,
      qcType: qc.qc_type,
      result: qc.result,
      inspectedAt: qc.inspected_at.toISOString(),
      ...(qc.disposition && { disposition: qc.disposition }),
    };
  });
  return summary;
}

/**
 * J-03 scope: a Work Order the jeweler has an ACTIVE or ENDED assignment on, where one of those
 * assignments started or ended since `since`, or the jeweler still holds it and the Work Order is
 * open or was completed since `since`.
 */
function historyScope(
  jewelerId: string,
  since: Date,
): Prisma.work_ordersWhereInput {
  return {
    OR: [
      {
        work_order_assignments: {
          some: {
            jeweler_user_id: jewelerId,
            status: { in: HISTORY_ASSIGNMENTS },
            OR: [
              { assigned_at: { gte: since } },
              { unassigned_at: { gte: since } },
            ],
          },
        },
      },
      {
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
        OR: [
          { status: { in: ['ASSIGNED', 'IN_PROGRESS'] } },
          { completed_at: { gte: since } },
        ],
      },
    ],
  };
}

/**
 * What the jeweler may still see of a Work Order: everything while the latest assignment is
 * ACTIVE; only up to the moment it ended otherwise (work done by others afterwards stays hidden).
 */
function visibility(row: HistoryRow) {
  const latest = row.work_order_assignments[0];
  if (!latest) throw new NotFoundException('Work Order history not found');
  const holds = latest.status === 'ACTIVE';
  const until = holds
    ? undefined
    : (latest.unassigned_at ?? latest.assigned_at);
  const visible = (at: Date) => !until || at <= until;
  return { latest, holds, visible };
}

function linkOf(
  row: LinkRow,
  relation: WorkOrderHistoryLink['relation'],
  mine: ReadonlySet<string>,
): WorkOrderHistoryLink {
  return {
    workOrderId: row.id,
    workOrderNo: row.work_order_no,
    workType: workTypeOf(row),
    attemptId: row.production_attempt_id,
    attemptNo: row.production_attempts.attempt_no,
    relation,
    createdAt: row.created_at.toISOString(),
    assignedToMe: mine.has(row.id),
  };
}

@Injectable()
export class PrismaJewelerWorkReadsRepository implements JewelerWorkReadsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findMaterialScope(
    workOrderId: string,
    jewelerId: string,
  ): Promise<WorkOrderMaterialScope> {
    const work = await this.prisma.work_orders.findFirst({
      where: {
        id: workOrderId,
        work_order_assignments: {
          some: { jeweler_user_id: jewelerId, status: 'ACTIVE' },
        },
        OR: ASSIGNED_WORK_SCOPE,
      },
      select: {
        id: true,
        order_id: true,
        ring_item_id: true,
        production_attempt_id: true,
        production_exceptions: {
          where: INCIDENTS,
          orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        },
      },
    });
    // Out of scope and unknown answer the same way, like the assigned detail.
    if (!work) throw new NotFoundException('Assigned Work Order not found');
    const steps = await this.prisma.work_order_steps.findMany({
      where: {
        work_orders: { production_attempt_id: work.production_attempt_id },
      },
      orderBy: [{ work_orders: { created_at: 'asc' } }, { sequence_no: 'asc' }],
      select: { id: true, step_code: true, step_snapshot_json: true },
    });
    const planned: PlannedMaterial[] = steps.flatMap((step) =>
      readStepMaterials(step.step_snapshot_json).map((material) => ({
        allocationId: material.allocationId,
        kind: material.kind,
        quantity: material.quantity,
        ...(material.certifiedGemstoneId && {
          certifiedGemstoneId: material.certifiedGemstoneId,
        }),
        stepId: step.id,
        stepCode: step.step_code,
      })),
    );
    const incidents = markContinuable(
      work.production_exceptions.flatMap((row) =>
        row.work_order_step_id
          ? [
              {
                exceptionId: row.id,
                stepId: row.work_order_step_id,
                exceptionType: row.exception_type,
                status: row.status,
                evidence: row.reason,
                createdAt: row.created_at.toISOString(),
                ...(row.resolution_note && {
                  resolution: row.resolution_note,
                }),
                ...(row.resolved_at && {
                  resolvedAt: row.resolved_at.toISOString(),
                }),
              },
            ]
          : [],
      ),
    );
    const shortageReports: ProductionIncident[] = incidents.filter(
      (incident) => incident.exceptionType === MATERIAL_SHORTAGE,
    );
    return {
      workOrderId: work.id,
      orderId: work.order_id,
      ringItemId: work.ring_item_id,
      attemptId: work.production_attempt_id,
      planned,
      shortageReports,
    };
  }

  async listHistory(
    jewelerId: string,
    since: Date,
    page: number,
    limit: number,
  ): Promise<ListHistoryRecord> {
    const where = historyScope(jewelerId, since);
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.work_orders.findMany({
          where,
          select: historySelect(jewelerId),
          orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.work_orders.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const facts = await this.historyFacts(rows);
    return {
      items: rows.map((row) => this.item(row, facts)),
      page,
      limit,
      total,
    };
  }

  /**
   * J-BE-06, batched for a page: the claim service codes and the QC results of the attempts, so
   * the list never needs one detail read per item.
   */
  private async historyFacts(rows: readonly HistoryRow[]) {
    const attemptIds = [
      ...new Set(rows.map((row) => row.production_attempt_id)),
    ];
    const [services, qcResults] = await Promise.all([
      claimServiceCodesOf(this.prisma, rows),
      attemptIds.length
        ? this.prisma.qc_results.findMany({
            where: { production_attempt_id: { in: attemptIds } },
            orderBy: [{ inspected_at: 'asc' }, { id: 'asc' }],
            select: QC_SUMMARY_SELECT,
          })
        : [],
    ]);
    return { services, qcResults };
  }

  async getHistory(
    workOrderId: string,
    jewelerId: string,
    since: Date,
  ): Promise<HistoryDetailRecord> {
    const row = await this.prisma.work_orders.findFirst({
      where: { AND: [{ id: workOrderId }, historyScope(jewelerId, since)] },
      select: historySelect(jewelerId),
    });
    if (!row) throw new NotFoundException('Work Order history not found');
    const { visible } = visibility(row);
    const [qcResults, incidentIds] = await Promise.all([
      this.prisma.qc_results.findMany({
        where: { production_attempt_id: row.production_attempt_id },
        orderBy: [{ inspected_at: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          work_order_id: true,
          production_attempt_id: true,
          qc_type: true,
          result: true,
          disposition: true,
          inspected_at: true,
          notes: true,
          checklist_json: true,
        },
      }),
      this.prisma.production_exceptions.findMany({
        where: { work_order_id: row.id },
        select: { id: true },
      }),
    ]);
    // Round = position among the attempt's QC results; only this Work Order's are shown.
    const qcRounds = qcResults.flatMap((qc, index) =>
      qc.work_order_id === row.id && visible(qc.inspected_at)
        ? [
            {
              qcResultId: qc.id,
              round: index + 1,
              qcType: qc.qc_type,
              result: qc.result,
              ...(qc.disposition && { disposition: qc.disposition }),
              inspectedAt: qc.inspected_at.toISOString(),
              // J-BE-02: what failed, from the round this jeweler may already see.
              ...(qc.notes && { notes: qc.notes }),
              ...(failedCriteriaOf(qc.checklist_json).length && {
                failedCriteria: failedCriteriaOf(qc.checklist_json),
              }),
              // J-BE-08: photos of a round the jeweler may see (inside the window above).
              ...(readStoredQcEvidence(qc.checklist_json).length && {
                storedEvidence: readStoredQcEvidence(qc.checklist_json),
              }),
            },
          ]
        : [],
    );
    const lineage = await this.lineage(
      row,
      jewelerId,
      [
        ...qcResults.filter((qc) => qc.work_order_id === row.id),
        ...incidentIds,
      ].map(({ id }) => id),
      visible,
    );
    const services = await claimServiceCodesOf(this.prisma, [row]);
    return {
      workOrder: this.item(row, { services, qcResults }),
      ...(row.production_attempts.parent_attempt_id && {
        parentAttemptId: row.production_attempts.parent_attempt_id,
      }),
      assignments: row.work_order_assignments.map((assignment) => ({
        assignmentId: assignment.id,
        status: assignment.status,
        assignedAt: assignment.assigned_at.toISOString(),
        ...(assignment.unassigned_at && {
          unassignedAt: assignment.unassigned_at.toISOString(),
        }),
      })),
      steps: row.work_order_steps.flatMap((step) =>
        step.completed_at && visible(step.completed_at)
          ? [
              {
                stepId: step.id,
                code: step.step_code,
                name: step.step_name,
                sequence: step.sequence_no,
                completedAt: step.completed_at.toISOString(),
                ...(step.result && { result: step.result }),
                ...(step.note && { note: step.note }),
              },
            ]
          : [],
      ),
      qcRounds,
      lineage,
    };
  }

  private item(
    row: HistoryRow,
    facts: {
      services: ReadonlyMap<string, string>;
      qcResults: readonly QcSummaryRow[];
    },
  ): HistoryItemRecord {
    const { latest, holds, visible } = visibility(row);
    const claimServiceCode = row.claim_id
      ? facts.services.get(row.production_attempt_id)
      : undefined;
    const qcSummary = qcSummaryOf(row, facts.qcResults, visible);
    const pkg = row.production_packages;
    return {
      workOrderId: row.id,
      workOrderNo: row.work_order_no,
      workType: workTypeOf(row),
      orderId: row.order_id,
      ...(row.claim_id && { claimId: row.claim_id }),
      ringItemId: row.ring_item_id,
      attemptId: row.production_attempt_id,
      attemptNo: row.production_attempts.attempt_no,
      attemptType: row.production_attempts.attempt_type,
      assignmentStatus: latest.status,
      assignedAt: latest.assigned_at.toISOString(),
      ...(latest.unassigned_at && {
        unassignedAt: latest.unassigned_at.toISOString(),
      }),
      ...(holds && {
        status: row.status,
        ...(row.completed_at && {
          completedAt: row.completed_at.toISOString(),
        }),
      }),
      stepsCompletedByMe: row.work_order_steps.filter(
        (step) => step.completed_at && visible(step.completed_at),
      ).length,
      ...(pkg && {
        personalizationPackage: lockedPackageType(pkg),
        ringItemVersionId: pkg.ring_item_version_id,
      }),
      ...(claimServiceCode && { claimServiceCode }),
      ...(qcSummary && { qcSummary }),
    };
  }

  /**
   * SOURCE: the Work Order a REWORK (`WO-RW-<qc or incident id>`) or REMAKE (`WO-RM-<qc id>`)
   * corrects, or the original Work Order of a claim's parent attempt. FOLLOW_UP: the REWORK /
   * REMAKE Work Orders created from this one's QC results or incidents.
   */
  private async lineage(
    row: HistoryRow,
    jewelerId: string,
    originIds: string[],
    visible: (at: Date) => boolean,
  ): Promise<WorkOrderHistoryLink[]> {
    const sourceWorkOrderId = await this.sourceWorkOrderId(row);
    const none: LinkRow[] = [];
    const [source, followUps] = await Promise.all([
      sourceWorkOrderId
        ? this.prisma.work_orders.findUnique({
            where: { id: sourceWorkOrderId },
            select: LINK_SELECT,
          })
        : null,
      originIds.length
        ? this.prisma.work_orders.findMany({
            where: {
              work_order_no: {
                in: originIds.flatMap((id) => [
                  REWORK_NUMBER_PREFIX + id,
                  REMAKE_NUMBER_PREFIX + id,
                ]),
              },
            },
            orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            select: LINK_SELECT,
          })
        : none,
    ]);
    const shown = followUps.filter((link) => visible(link.created_at));
    const linked = [...(source ? [source] : []), ...shown];
    const mine = new Set(
      linked.length
        ? (
            await this.prisma.work_order_assignments.findMany({
              where: {
                work_order_id: { in: linked.map((link) => link.id) },
                jeweler_user_id: jewelerId,
                status: { in: HISTORY_ASSIGNMENTS },
              },
              select: { work_order_id: true },
            })
          ).map((assignment) => assignment.work_order_id)
        : [],
    );
    return [
      ...(source ? [linkOf(source, 'SOURCE', mine)] : []),
      ...shown.map((link) => linkOf(link, 'FOLLOW_UP', mine)),
    ];
  }

  private async sourceWorkOrderId(row: HistoryRow) {
    const prefix = [REWORK_NUMBER_PREFIX, REMAKE_NUMBER_PREFIX].find((value) =>
      row.work_order_no.startsWith(value),
    );
    const originId = prefix && row.work_order_no.slice(prefix.length);
    if (originId && isUUID(originId)) {
      const [qc, incident] = await Promise.all([
        this.prisma.qc_results.findUnique({
          where: { id: originId },
          select: { work_order_id: true },
        }),
        this.prisma.production_exceptions.findUnique({
          where: { id: originId },
          select: { work_order_id: true },
        }),
      ]);
      return qc?.work_order_id ?? incident?.work_order_id ?? undefined;
    }
    const parentAttemptId = row.production_attempts.parent_attempt_id;
    if (row.claim_id && parentAttemptId) {
      // Same pick as the claim repair: the first Work Order of the parent attempt with a package.
      const original = await this.prisma.work_orders.findFirst({
        where: {
          production_attempt_id: parentAttemptId,
          production_package_id: { not: null },
        },
        orderBy: { created_at: 'asc' },
        select: { id: true },
      });
      return original?.id;
    }
    return undefined;
  }
}
