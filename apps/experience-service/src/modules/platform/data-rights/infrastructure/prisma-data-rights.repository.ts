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
import type {
  DataRightsRepository,
  DueExportArchive,
  ExecutionContext,
  ExecutionOutcome,
  RunOwner,
} from '../application/data-rights.repository';
import {
  claimExecution,
  isDataRightsRequestType,
  readExecution,
  startExecution,
  withStep,
  type DataRightsStepCode,
  type Execution,
  type ExecutionStep,
  type ExportArchive,
} from '../domain/data-rights-execution';
import { nextDataRightsStatus } from '../domain/data-rights-policy';

type Tx = Prisma.TransactionClient;

function jsonObject(value: Prisma.JsonValue): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/** Plain JSON copy (drops undefined fields) for a Prisma Json column. */
function toJson(value: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}

function auditReason(value: Prisma.JsonValue): string | undefined {
  const reason = jsonObject(value)?.reason;
  return typeof reason === 'string' ? reason : undefined;
}

function reviewDetails(row: privacy_requests) {
  const summary = jsonObject(row.resolution_summary_json);
  return {
    summary: summary ?? {},
    revision: typeof summary?.revision === 'number' ? summary.revision : 0,
    holdReason:
      typeof summary?.holdReason === 'string' ? summary.holdReason : undefined,
    decisionReason:
      typeof summary?.decisionReason === 'string'
        ? summary.decisionReason
        : undefined,
    execution: readExecution(summary?.execution),
  };
}

function toExecutionView(
  execution: Execution,
): NonNullable<DataRightsCase['execution']> {
  return {
    attempt: execution.attempt,
    startedAt: execution.startedAt,
    finishedAt: execution.finishedAt,
    state: execution.state,
    failureCode: execution.failureCode,
    steps: execution.steps.map((step) => ({
      code: step.code,
      status: step.status,
      startedAt: step.startedAt,
      finishedAt: step.finishedAt,
      detail: step.detail,
      errorCode: step.errorCode,
    })),
  };
}

function toExportInfo(
  archive: ExportArchive,
): NonNullable<DataRightsCase['exportInfo']> {
  return {
    status: archive.deletedAt === undefined ? 'READY' : 'EXPIRED',
    sizeBytes: archive.sizeBytes,
    fileCount: archive.fileCount,
    expiresAt: archive.expiresAt,
    emailedAt: archive.emailedAt,
    deletedAt: archive.deletedAt,
  };
}

function toCase(row: privacy_requests, admin: boolean): DataRightsCase {
  const review = reviewDetails(row);
  const execution = review.execution;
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
      ...(execution && { execution: toExecutionView(execution) }),
      ...(execution?.archive && {
        exportInfo: toExportInfo(execution.archive),
      }),
    }),
  };
}

async function lockRequest(tx: Tx, caseId: string) {
  await tx.$queryRaw`SELECT id FROM platform.privacy_requests WHERE id = ${caseId}::uuid FOR UPDATE`;
  return tx.privacy_requests.findUnique({ where: { id: caseId } });
}

/** The execution `owner` may change, or undefined when the run lost ownership. */
function ownedExecution(
  row: privacy_requests | null,
  owner: RunOwner,
): { row: privacy_requests; execution: Execution } | undefined {
  if (!row || row.status !== 'PROCESSING') return undefined;
  const execution = reviewDetails(row).execution;
  return execution?.state === 'RUNNING' &&
    execution.attempt === owner.attempt &&
    execution.runId === owner.runId
    ? { row, execution }
    : undefined;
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
      const row = await lockRequest(tx, input.caseId);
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
      if (
        input.decision === 'START' &&
        !isDataRightsRequestType(row.request_type)
      )
        throw new ConflictException('DATA_RIGHTS_DECISION_NOT_ALLOWED');

      const now = new Date();
      const revision = review.revision + 1;
      const holdReason =
        input.decision === 'HOLD'
          ? input.reason
          : input.decision === 'RESUME' || input.decision === 'REJECT'
            ? null
            : (review.holdReason ?? null);
      let execution = review.execution;
      if (
        input.decision === 'START' &&
        isDataRightsRequestType(row.request_type)
      )
        execution = startExecution(execution, row.request_type, now);
      else if (input.decision === 'FAIL' && execution?.state === 'RUNNING')
        execution = {
          ...execution,
          state: 'FAILED',
          finishedAt: now.toISOString(),
          failureCode: 'FAILED_BY_ADMIN',
        };
      const updated = await tx.privacy_requests.update({
        where: { id: row.id },
        data: {
          status,
          updated_at: now,
          assigned_admin_user_id: input.adminId,
          ...(input.decision === 'APPROVE' || input.decision === 'REJECT'
            ? { decided_at: now }
            : {}),
          resolution_summary_json: toJson({
            ...review.summary,
            revision,
            holdReason,
            decisionReason: input.reason,
            ...(execution === undefined ? {} : { execution }),
          }),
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
            ...(input.decision === 'START' && execution
              ? { attempt: execution.attempt }
              : {}),
          },
        },
      });
      return toCase(updated, true);
    });
  }

  async loadExecution(caseId: string): Promise<ExecutionContext | undefined> {
    const row = await this.prisma.privacy_requests.findUnique({
      where: { id: caseId },
    });
    if (!row || !isDataRightsRequestType(row.request_type)) return undefined;
    const review = reviewDetails(row);
    return {
      caseId: row.id,
      requestNo: row.request_no,
      requestType: row.request_type,
      status: row.status,
      onHold: review.holdReason !== undefined,
      requesterCustomerIdentityId: row.requester_customer_identity_id,
      assignedAdminUserId: row.assigned_admin_user_id ?? undefined,
      execution: review.execution,
    };
  }

  claimRun(owner: RunOwner): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockRequest(tx, owner.caseId);
      if (!row || row.status !== 'PROCESSING') return false;
      const review = reviewDetails(row);
      const execution = review.execution;
      if (
        review.holdReason !== undefined ||
        execution?.state !== 'RUNNING' ||
        execution.attempt !== owner.attempt
      )
        return false;
      await tx.privacy_requests.update({
        where: { id: row.id },
        data: {
          resolution_summary_json: toJson({
            ...review.summary,
            execution: claimExecution(execution, owner.runId),
          }),
        },
      });
      return true;
    });
  }

  recordStep(
    owner: RunOwner,
    code: DataRightsStepCode,
    step: Omit<ExecutionStep, 'code'>,
    archive?: ExportArchive,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const owned = ownedExecution(await lockRequest(tx, owner.caseId), owner);
      if (!owned) return false;
      const execution = withStep(owned.execution, code, step);
      const now = new Date();
      await tx.privacy_requests.update({
        where: { id: owned.row.id },
        data: {
          updated_at: now,
          resolution_summary_json: toJson({
            ...reviewDetails(owned.row).summary,
            execution:
              archive === undefined ? execution : { ...execution, archive },
          }),
        },
      });
      if (step.status === 'DONE' || step.status === 'FAILED') {
        const outcome = step.detail ?? step.errorCode ?? step.status;
        await tx.audit_logs.create({
          data: {
            entity_type: 'DATA_RIGHTS_REQUEST',
            entity_id: owned.row.id,
            action: step.status === 'DONE' ? 'STEP_DONE' : 'STEP_FAILED',
            result_status: owned.row.status,
            change_summary_json: toJson({
              attempt: owner.attempt,
              step: code,
              errorCode: step.errorCode,
              reason: `${code}: ${outcome}`,
            }),
          },
        });
      }
      return true;
    });
  }

  finishExecution(
    owner: RunOwner,
    outcome: ExecutionOutcome,
    now: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const owned = ownedExecution(await lockRequest(tx, owner.caseId), owner);
      if (!owned) return false;
      const review = reviewDetails(owned.row);
      const revision = review.revision + 1;
      const execution: Execution = {
        ...owned.execution,
        state: outcome.state,
        finishedAt: now.toISOString(),
        ...(outcome.state === 'COMPLETED'
          ? {}
          : { failureCode: outcome.failureCode }),
      };
      await tx.privacy_requests.update({
        where: { id: owned.row.id },
        data: {
          status: outcome.state,
          updated_at: now,
          ...(outcome.state === 'COMPLETED' ? { completed_at: now } : {}),
          resolution_summary_json: toJson({
            ...review.summary,
            revision,
            ...(outcome.state === 'REJECTED'
              ? { decisionReason: outcome.reason }
              : {}),
            execution,
          }),
        },
      });
      const action =
        outcome.state === 'COMPLETED'
          ? 'AUTO_COMPLETE'
          : outcome.state === 'FAILED'
            ? 'AUTO_FAIL'
            : 'AUTO_REJECT';
      await tx.audit_logs.create({
        data: {
          entity_type: 'DATA_RIGHTS_REQUEST',
          entity_id: owned.row.id,
          action,
          result_status: outcome.state,
          change_summary_json: toJson({
            previousStatus: owned.row.status,
            revision,
            attempt: owner.attempt,
            ...(outcome.state === 'COMPLETED'
              ? {}
              : {
                  failureCode: outcome.failureCode,
                  reason:
                    outcome.state === 'REJECTED'
                      ? outcome.reason
                      : outcome.failureCode,
                }),
          }),
        },
      });
      return true;
    });
  }

  async findExpiredArchives(
    now: Date,
    limit: number,
  ): Promise<DueExportArchive[]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; object_key: string }[]
    >`
      SELECT id, resolution_summary_json #>> '{execution,archive,objectKey}' AS object_key
      FROM platform.privacy_requests
      WHERE request_type = 'EXPORT_DATA'
        AND resolution_summary_json #>> '{execution,archive,objectKey}' IS NOT NULL
        AND resolution_summary_json #>> '{execution,archive,deletedAt}' IS NULL
        AND (resolution_summary_json #>> '{execution,archive,expiresAt}')::timestamptz <= ${now}
      ORDER BY (resolution_summary_json #>> '{execution,archive,expiresAt}')::timestamptz, id
      LIMIT ${limit}
    `;
    return rows.map((row) => ({ caseId: row.id, objectKey: row.object_key }));
  }

  markArchiveDeleted(caseId: string, objectKey: string, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockRequest(tx, caseId);
      if (!row) return;
      const review = reviewDetails(row);
      const execution = review.execution;
      const archive = execution?.archive;
      if (
        !execution ||
        !archive ||
        archive.objectKey !== objectKey ||
        archive.deletedAt !== undefined
      )
        return;
      await tx.privacy_requests.update({
        where: { id: row.id },
        data: {
          resolution_summary_json: toJson({
            ...review.summary,
            execution: {
              ...execution,
              archive: { ...archive, deletedAt: now.toISOString() },
            },
          }),
        },
      });
      await tx.audit_logs.create({
        data: {
          entity_type: 'DATA_RIGHTS_REQUEST',
          entity_id: row.id,
          action: 'EXPORT_EXPIRED',
          result_status: row.status,
          change_summary_json: {
            reason: 'Export archive deleted after 7 days',
          },
        },
      });
    });
  }
}
