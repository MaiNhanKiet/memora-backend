import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { DataRightsCase } from '@app/contracts';
import type {
  Prisma,
  privacy_requests,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { DataRightsRepository } from '../application/data-rights.repository';
import { nextDataRightsStatus } from '../domain/data-rights-policy';

function jsonObject(value: Prisma.JsonValue): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

function auditReason(value: Prisma.JsonValue): string | undefined {
  const reason = jsonObject(value)?.reason;
  return typeof reason === 'string' ? reason : undefined;
}

function reviewDetails(row: privacy_requests) {
  const summary = jsonObject(row.resolution_summary_json);
  return {
    revision: typeof summary?.revision === 'number' ? summary.revision : 0,
    holdReason:
      typeof summary?.holdReason === 'string' ? summary.holdReason : undefined,
    decisionReason:
      typeof summary?.decisionReason === 'string'
        ? summary.decisionReason
        : undefined,
  };
}

function toCase(row: privacy_requests, admin: boolean): DataRightsCase {
  const review = reviewDetails(row);
  return {
    caseId: row.id,
    requestNo: row.request_no,
    requestType: row.request_type,
    status: row.status,
    revision: review.revision,
    submittedAt: row.submitted_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...(admin && {
      requesterCustomerIdentityId: row.requester_customer_identity_id,
      assignedAdminUserId: row.assigned_admin_user_id ?? undefined,
      holdReason: review.holdReason,
      decisionReason: review.decisionReason,
      decidedAt: row.decided_at?.toISOString(),
      completedAt: row.completed_at?.toISOString(),
    }),
  };
}

@Injectable()
export class PrismaDataRightsRepository implements DataRightsRepository {
  constructor(private readonly prisma: PrismaService) {}

  submit(input: Parameters<DataRightsRepository['submit']>[0]) {
    return this.prisma.$transaction(async (tx) => {
      const { requestId, requestType, customerIdentityId, userId } = input;
      const inserted = await tx.privacy_requests.createMany({
        data: {
          id: requestId,
          request_no: `PR-${requestId}`,
          requester_customer_identity_id: customerIdentityId,
          request_type: requestType,
          target_type: 'DATA_SUBJECT',
          scope_snapshot_json: { scope: 'OWN_DATA' },
        },
        skipDuplicates: true,
      });
      const row = await tx.privacy_requests.findFirst({
        where: {
          id: requestId,
          requester_customer_identity_id: customerIdentityId,
        },
      });
      if (
        !row ||
        row.request_type !== requestType ||
        row.target_type !== 'DATA_SUBJECT'
      )
        throw new ConflictException('DATA_RIGHTS_REQUEST_ID_IN_USE');
      if (inserted.count === 1) {
        await tx.audit_logs.create({
          data: {
            actor_user_id: userId,
            actor_customer_identity_id: customerIdentityId,
            entity_type: 'DATA_RIGHTS_REQUEST',
            entity_id: row.id,
            action: 'SUBMIT',
            result_status: row.status,
            change_summary_json: { revision: 0 },
          },
        });
      }
      return toCase(row, false);
    });
  }

  list(page: number, limit: number, status?: string) {
    const where: Prisma.privacy_requestsWhereInput = { status };
    return this.prisma.$transaction(
      async (tx) => {
        const [rows, total] = await Promise.all([
          tx.privacy_requests.findMany({
            where,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: [{ submitted_at: 'desc' }, { id: 'desc' }],
          }),
          tx.privacy_requests.count({ where }),
        ]);
        return { items: rows.map((row) => toCase(row, true)), total };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async get(caseId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const row = await tx.privacy_requests.findUnique({
          where: { id: caseId },
        });
        if (!row) throw new NotFoundException('Data rights request not found');
        const events = await tx.audit_logs.findMany({
          where: { entity_type: 'DATA_RIGHTS_REQUEST', entity_id: caseId },
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        });
        return {
          ...toCase(row, true),
          history: events.map((event) => ({
            action: event.action,
            status: event.result_status ?? '',
            occurredAt: event.created_at.toISOString(),
            actorUserId: event.actor_user_id ?? undefined,
            reason: auditReason(event.change_summary_json),
          })),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  decide(input: Parameters<DataRightsRepository['decide']>[0]) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM platform.privacy_requests WHERE id = ${input.caseId}::uuid FOR UPDATE`;
      const row = await tx.privacy_requests.findUnique({
        where: { id: input.caseId },
      });
      if (!row) throw new NotFoundException('Data rights request not found');
      const review = reviewDetails(row);
      if (review.revision !== input.expectedRevision)
        throw new ConflictException(
          `DATA_RIGHTS_REVISION_CHANGED:${review.revision}`,
        );
      const status = nextDataRightsStatus(
        row.status,
        input.decision,
        review.holdReason !== undefined,
      );
      if (status === undefined)
        throw new ConflictException('DATA_RIGHTS_DECISION_NOT_ALLOWED');

      const now = new Date();
      const revision = review.revision + 1;
      const holdReason =
        input.decision === 'HOLD'
          ? input.reason
          : input.decision === 'RESUME' || input.decision === 'REJECT'
            ? null
            : (review.holdReason ?? null);
      const updated = await tx.privacy_requests.update({
        where: { id: row.id },
        data: {
          status,
          updated_at: now,
          assigned_admin_user_id: input.adminId,
          ...(input.decision === 'APPROVE' || input.decision === 'REJECT'
            ? { decided_at: now }
            : {}),
          ...(input.decision === 'COMPLETE' ? { completed_at: now } : {}),
          resolution_summary_json: {
            revision,
            holdReason,
            decisionReason: input.reason,
          },
        },
      });
      await tx.audit_logs.create({
        data: {
          actor_user_id: input.adminId,
          entity_type: 'DATA_RIGHTS_REQUEST',
          entity_id: row.id,
          action: input.decision,
          result_status: status,
          change_summary_json: {
            previousStatus: row.status,
            revision,
            onHold: holdReason !== null,
            reason: input.reason,
          },
        },
      });
      return toCase(updated, true);
    });
  }
}
