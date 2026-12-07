import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { Prisma } from '../../../../../generated/prisma/client';
import {
  ChangeRequestAlreadySubmittedError,
  type ChangeRequestDecisionWrite,
  type ChangeRequestFilter,
  type ChangeRequestRecord,
  type ChangeRequestRepository,
  type ChangeRequestWrite,
} from '../application/change-request.repository';

interface ChangeRequestRow {
  readonly id: string;
  readonly order_id: string;
  readonly ring_item_id: string;
  readonly from_version_id: string;
  readonly reason: string;
  readonly status: string;
  readonly requested_changes_json: unknown;
  readonly created_at: Date;
  readonly reviewed_by_user_id: string | null;
  readonly reviewed_at: Date | null;
  readonly decision_note: string | null;
  readonly created_version_id: string | null;
}

const SUBMITTED = 'SUBMITTED';
const APPROVING = 'APPROVING';

@Injectable()
export class PrismaChangeRequestRepository implements ChangeRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async hasActiveDesignLock(orderId: string): Promise<boolean> {
    const lock = await this.prisma.design_locks.findFirst({
      where: { order_id: orderId, status: 'ACTIVE' },
      select: { id: true },
    });
    return lock !== null;
  }

  async findSubmittedByRingItem(
    ringItemId: string,
  ): Promise<ChangeRequestRecord | undefined> {
    const row = await this.prisma.change_requests.findFirst({
      where: {
        ring_item_id: ringItemId,
        status: { in: [SUBMITTED, APPROVING] },
      },
    });
    return row === null ? undefined : toRecord(row);
  }

  async create(write: ChangeRequestWrite): Promise<ChangeRequestRecord> {
    try {
      const row = await this.prisma.change_requests.create({
        data: {
          order_id: write.orderId,
          ring_item_id: write.ringItemId,
          from_version_id: write.fromVersionId,
          requested_by_customer_identity_id: write.customerIdentityId,
          reason: write.reason,
          requested_changes_json:
            write.requestedChanges as Prisma.InputJsonObject,
          status: SUBMITTED,
        },
      });
      return toRecord(row);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ChangeRequestAlreadySubmittedError();
      }
      throw error;
    }
  }

  async findById(
    changeRequestId: string,
  ): Promise<ChangeRequestRecord | undefined> {
    const row = await this.prisma.change_requests.findUnique({
      where: { id: changeRequestId },
    });
    return row === null ? undefined : toRecord(row);
  }

  async list(
    filter: ChangeRequestFilter,
  ): Promise<{ items: readonly ChangeRequestRecord[]; total: number }> {
    const where = {
      status: filter.status,
      ...(filter.orderId === undefined ? {} : { order_id: filter.orderId }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.change_requests.findMany({
        where,
        orderBy:
          filter.status === SUBMITTED
            ? [{ created_at: 'asc' }, { id: 'asc' }]
            : [{ reviewed_at: 'desc' }, { id: 'asc' }],
        skip: filter.offset,
        take: filter.limit,
      }),
      this.prisma.change_requests.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  runExclusive<T>(changeRequestId: string, work: () => Promise<T>): Promise<T> {
    // The transaction only holds the lock; `work` uses the normal pool and only does local reads
    // and compare-and-set writes (the Commerce call runs outside, after APPROVING is stored).
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`change-request:${changeRequestId}`}::text, 0))`;
        return work();
      },
      { maxWait: 10_000, timeout: 15_000 },
    );
  }

  async decide(
    write: ChangeRequestDecisionWrite,
  ): Promise<ChangeRequestRecord | undefined> {
    const result = await this.prisma.change_requests.updateMany({
      where: { id: write.changeRequestId, status: SUBMITTED },
      data: {
        status: 'REJECTED',
        reviewed_by_user_id: write.reviewerUserId,
        reviewed_at: new Date(),
        decision_note: write.note ?? null,
      },
    });
    return result.count === 0
      ? undefined
      : this.findById(write.changeRequestId);
  }

  async beginApproval(
    write: ChangeRequestDecisionWrite,
  ): Promise<ChangeRequestRecord | undefined> {
    const result = await this.prisma.change_requests.updateMany({
      where: { id: write.changeRequestId, status: SUBMITTED },
      data: {
        status: APPROVING,
        reviewed_by_user_id: write.reviewerUserId,
        reviewed_at: new Date(),
        decision_note: write.note ?? null,
      },
    });
    return result.count === 0
      ? undefined
      : this.findById(write.changeRequestId);
  }

  async completeApproval(
    changeRequestId: string,
    createdVersionId: string,
  ): Promise<ChangeRequestRecord | undefined> {
    const result = await this.prisma.change_requests.updateMany({
      where: { id: changeRequestId, status: APPROVING },
      data: { status: 'APPLIED', created_version_id: createdVersionId },
    });
    return result.count === 0 ? undefined : this.findById(changeRequestId);
  }

  async revertApproval(
    changeRequestId: string,
  ): Promise<ChangeRequestRecord | undefined> {
    const result = await this.prisma.change_requests.updateMany({
      where: { id: changeRequestId, status: APPROVING },
      data: {
        status: SUBMITTED,
        reviewed_by_user_id: null,
        reviewed_at: null,
        decision_note: null,
      },
    });
    return result.count === 0 ? undefined : this.findById(changeRequestId);
  }
}

function toRecord(row: ChangeRequestRow): ChangeRequestRecord {
  const changes = row.requested_changes_json;
  return {
    changeRequestId: row.id,
    orderId: row.order_id,
    ringItemId: row.ring_item_id,
    fromVersionId: row.from_version_id,
    status: row.status,
    reason: row.reason,
    requestedChanges:
      typeof changes === 'object' && changes !== null && !Array.isArray(changes)
        ? (changes as Record<string, unknown>)
        : {},
    requestedAt: row.created_at,
    reviewedByUserId: row.reviewed_by_user_id ?? undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    decisionNote: row.decision_note ?? undefined,
    createdVersionId: row.created_version_id ?? undefined,
  };
}

/** Prisma P2002: the one-SUBMITTED-per-ring-item partial unique index refused the row. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
