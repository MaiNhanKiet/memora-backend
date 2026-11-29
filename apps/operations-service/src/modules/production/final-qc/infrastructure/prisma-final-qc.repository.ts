import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  FinalQcQueueItem,
  GetOrderFinalQcProofResponse,
  ListFinalQcQueueResponse,
} from '@app/contracts';
import type {
  FinalQcRepository,
  FinalQcTarget,
  RecordFinalQcInput,
} from '../application/final-qc.repository';

interface Candidate {
  order_id: string;
  final_confirmation_id: string;
  lock_id: string;
  ring_item_id: string;
  ring_item_version_id: string;
  attempt_id: string | null;
  work_order_id: string | null;
  qc_id: string | null;
  qc_result: string | null;
}

// Drive the read from the lock so a missing attempt, work order or QC leaves
// a row that prevents order-level readiness.
const CANDIDATES = Prisma.sql`
  SELECT lock.order_id, lock.final_confirmation_id, lock.id AS lock_id,
         item.ring_item_id, item.ring_item_version_id, attempt.id AS attempt_id,
         work.id AS work_order_id, qc.id AS qc_id, qc.result AS qc_result
  FROM production.design_locks AS lock
  JOIN production.design_lock_items AS item ON item.design_lock_id = lock.id
  LEFT JOIN LATERAL (
    SELECT a.id, a.status FROM production.production_attempts AS a
    WHERE a.ring_item_id = item.ring_item_id AND a.claim_id IS NULL
      AND a.attempt_type IN ('ORIGINAL', 'REMAKE')
    ORDER BY a.attempt_no DESC, a.created_at DESC, a.id DESC LIMIT 1
  ) AS attempt ON attempt.status IN ('AWAITING_QC', 'COMPLETED')
  LEFT JOIN LATERAL (
    SELECT w.id, w.status FROM production.work_orders AS w
    JOIN production.production_packages AS p ON p.id = w.production_package_id
    WHERE w.production_attempt_id = attempt.id AND w.claim_id IS NULL
      AND w.order_id = lock.order_id AND w.ring_item_id = item.ring_item_id
      AND p.design_lock_id = lock.id AND p.ring_item_id = item.ring_item_id
      AND p.ring_item_version_id = item.ring_item_version_id AND p.status = 'CURRENT'
    ORDER BY w.created_at DESC, w.id DESC LIMIT 1
  ) AS work ON work.status = 'COMPLETED'
  LEFT JOIN LATERAL (
    SELECT q.id, q.result FROM production.qc_results AS q
    WHERE q.production_attempt_id = attempt.id AND q.work_order_id = work.id
      AND q.ring_item_id = item.ring_item_id AND q.claim_id IS NULL AND q.qc_type = 'FINAL'
    ORDER BY q.inspected_at DESC, q.id DESC LIMIT 1
  ) AS qc ON TRUE
  WHERE lock.status = 'ACTIVE'
`;

@Injectable()
export class PrismaFinalQcRepository implements FinalQcRepository {
  constructor(private readonly prisma: PrismaService) {}

  async queue(
    orderId: string | undefined,
    page: number,
    limit: number,
  ): Promise<ListFinalQcQueueResponse> {
    const eligible = Prisma.sql`
      SELECT * FROM (${CANDIDATES}) AS candidate
      WHERE work_order_id IS NOT NULL AND qc_id IS NULL
      ${orderId ? Prisma.sql`AND order_id = ${orderId}::uuid` : Prisma.empty}
    `;
    const [rows, counts] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<FinalQcQueueItem[]>`
        SELECT order_id AS "orderId", ring_item_id AS "ringItemId",
               ring_item_version_id AS "ringItemVersionId", attempt_id AS "attemptId",
               work_order_id AS "workOrderId"
        FROM (${eligible}) AS queue
        ORDER BY order_id, ring_item_id LIMIT ${limit} OFFSET ${(page - 1) * limit}
      `,
        this.prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM (${eligible}) AS queue
      `,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows, page, limit, total: counts[0]?.total ?? 0 };
  }

  async findTarget(attemptId: string): Promise<FinalQcTarget> {
    const attempt = await this.prisma.production_attempts.findUnique({
      where: { id: attemptId },
      select: { id: true },
    });
    if (!attempt) throw new NotFoundException('Production attempt not found');
    const candidate = await this.getCandidate(this.prisma, attemptId);
    return {
      orderId: candidate.order_id,
      finalConfirmationId: candidate.final_confirmation_id,
      ringItemId: candidate.ring_item_id,
      ringItemVersionId: candidate.ring_item_version_id,
    };
  }

  record(
    input: RecordFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM production.production_attempts WHERE id = ${input.attemptId}::uuid FOR UPDATE`;
      const candidate = await this.getCandidate(tx, input.attemptId);
      if (
        candidate.order_id !== target.orderId ||
        candidate.final_confirmation_id !== target.finalConfirmationId ||
        candidate.ring_item_id !== target.ringItemId ||
        candidate.ring_item_version_id !== target.ringItemVersionId
      ) {
        throw new ConflictException('Production lock changed');
      }
      const existing = await tx.qc_results.findFirst({
        where: {
          production_attempt_id: input.attemptId,
          qc_type: 'FINAL',
          claim_id: null,
        },
        orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
      });
      if (existing) {
        const checklist = existing.checklist_json;
        if (
          existing.id !== candidate.qc_id ||
          existing.result !== input.result ||
          existing.notes !== (input.notes ?? null) ||
          checklist === null ||
          typeof checklist !== 'object' ||
          Array.isArray(checklist) ||
          !Object.entries(input.checklist).every(
            ([key, value]) => checklist[key] === value,
          )
        ) {
          throw new ConflictException(
            'Final QC already recorded for this attempt',
          );
        }
        return existing.id;
      }
      if (!canCreate) throw new ConflictException('Order is not in production');
      const assigned = await tx.work_order_assignments.findFirst({
        where: {
          work_order_id: candidate.work_order_id,
          jeweler_user_id: input.reviewerId,
        },
        select: { id: true },
      });
      if (assigned)
        throw new ConflictException(
          'Final QC reviewer must be independent of production',
        );
      const qc = await tx.qc_results.create({
        data: {
          ring_item_id: candidate.ring_item_id,
          work_order_id: candidate.work_order_id,
          production_attempt_id: input.attemptId,
          reviewer_user_id: input.reviewerId,
          result: input.result,
          checklist_json: { ...input.checklist },
          notes: input.notes,
        },
        select: { id: true },
      });
      return qc.id;
    });
  }

  async getProof(
    orderId: string,
    finalConfirmationId: string,
  ): Promise<GetOrderFinalQcProofResponse> {
    const candidates = await this.prisma.$queryRaw<Candidate[]>`
      ${CANDIDATES} AND lock.order_id = ${orderId}::uuid AND lock.final_confirmation_id = ${finalConfirmationId}::uuid
    `;
    const items = candidates.flatMap((candidate) =>
      candidate.qc_result === 'PASS' && candidate.qc_id
        ? [
            {
              ringItemId: candidate.ring_item_id,
              ringItemVersionId: candidate.ring_item_version_id,
              qcResultId: candidate.qc_id,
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
  ): Promise<Candidate & { work_order_id: string }> {
    const [candidate] = await tx.$queryRaw<Candidate[]>`
      SELECT * FROM (${CANDIDATES}) AS candidate WHERE attempt_id = ${attemptId}::uuid
    `;
    if (!candidate?.work_order_id)
      throw new ConflictException(
        'Latest locked work order is not ready for Final QC',
      );
    return { ...candidate, work_order_id: candidate.work_order_id };
  }
}
