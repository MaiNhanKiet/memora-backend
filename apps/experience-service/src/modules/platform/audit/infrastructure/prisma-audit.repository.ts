import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  audit_logs,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  AuditLogRecord,
  AuditRepository,
  CreateAuditLogInput,
  ListAuditLogsParams,
  StoreAuditEventInput,
} from '../application/audit.repository';

function toAuditLogRecord(row: audit_logs): AuditLogRecord {
  return {
    id: row.id,
    actorUserId: row.actor_user_id ?? undefined,
    actorCustomerIdentityId: row.actor_customer_identity_id ?? undefined,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id ?? undefined,
    requestId: row.request_id ?? undefined,
    traceId: row.trace_id ?? undefined,
    resultStatus: row.result_status ?? undefined,
    changeSummaryJson: row.change_summary_json ?? undefined,
    metadataJson: row.metadata_json ?? undefined,
    ipAddress: row.ip_address ?? undefined,
    userAgent: row.user_agent ?? undefined,
    createdAt: row.created_at,
  };
}

export function toAuditLogsWhere(
  params: ListAuditLogsParams,
): Prisma.audit_logsWhereInput {
  const where: Prisma.audit_logsWhereInput = {};

  if (params.actorUserId) {
    where.actor_user_id = params.actorUserId;
  }
  if (params.actorCustomerIdentityId) {
    where.actor_customer_identity_id = params.actorCustomerIdentityId;
  }
  if (params.entityType) {
    where.entity_type = params.entityType;
  }
  if (params.entityId) {
    where.entity_id = params.entityId;
  }
  if (params.action) {
    where.action = params.action;
  }
  if (params.resultStatus) {
    where.result_status = params.resultStatus;
  }

  if (params.fromDate || params.toDate) {
    where.created_at = {};
    if (params.fromDate) {
      where.created_at.gte = params.fromDate;
    }
    if (params.toDate) {
      where.created_at.lte = params.toDate;
    }
  }
  return where;
}

@Injectable()
export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAuditLogs(params: ListAuditLogsParams): Promise<{
    readonly items: readonly AuditLogRecord[];
    readonly total: number;
  }> {
    const where = toAuditLogsWhere(params);

    const [items, total] = await Promise.all([
      this.prisma.audit_logs.findMany({
        where,
        skip: params.skip,
        take: params.take,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.audit_logs.count({ where }),
    ]);

    return { items: items.map(toAuditLogRecord), total };
  }

  async createAuditLog(data: CreateAuditLogInput): Promise<AuditLogRecord> {
    const created = await this.prisma.audit_logs.create({
      data: {
        actor_user_id: data.actorUserId ?? null,
        action: data.action,
        entity_type: data.entityType,
        entity_id: data.entityId ?? null,
        request_id: data.requestId ?? null,
        trace_id: data.traceId ?? null,
        result_status: data.resultStatus ?? null,
        change_summary_json:
          (data.changeSummaryJson as Prisma.InputJsonValue | undefined) ?? {},
        metadata_json:
          (data.metadataJson as Prisma.InputJsonValue | undefined) ?? {},
      },
    });
    return toAuditLogRecord(created);
  }

  /** `INSERT ... ON CONFLICT DO NOTHING` on the primary key (the producer's auditId). */
  async storeAuditEvent(data: StoreAuditEventInput): Promise<boolean> {
    const result = await this.prisma.audit_logs.createMany({
      data: [
        {
          id: data.id,
          created_at: data.createdAt,
          actor_user_id: data.actorUserId ?? null,
          actor_customer_identity_id: data.actorCustomerIdentityId ?? null,
          action: data.action,
          entity_type: data.entityType,
          entity_id: data.entityId ?? null,
          request_id: data.requestId ?? null,
          trace_id: data.traceId ?? null,
          result_status: data.resultStatus,
          change_summary_json: data.changeSummaryJson as Prisma.InputJsonValue,
          metadata_json: data.metadataJson as Prisma.InputJsonValue,
          ip_address: data.ipAddress ?? null,
          user_agent: data.userAgent ?? null,
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  /** One bounded batch, oldest first (uses the `created_at` index). */
  async deleteCreatedBefore(cutoff: Date, limit: number): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM platform.audit_logs
      WHERE id IN (
        SELECT id FROM platform.audit_logs
        WHERE created_at < ${cutoff}
        ORDER BY created_at
        LIMIT ${limit}
      )`;
  }
}
