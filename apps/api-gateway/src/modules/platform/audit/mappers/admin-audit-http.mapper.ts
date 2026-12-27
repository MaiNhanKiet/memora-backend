import type {
  ListAuditLogsRequest,
  ListAuditLogsResponse,
  VerifiedActor,
} from '@app/contracts';
import type { ListAuditLogsQueryDto, ListAuditLogsResponseDto } from '../dto';

export function toListAuditLogsGrpcRequest(
  actor: VerifiedActor,
  query: ListAuditLogsQueryDto,
): ListAuditLogsRequest {
  return {
    actor,
    actorUserId: query.actorUserId,
    entityType: query.entityType,
    entityId: query.entityId,
    action: query.action,
    field: query.field,
    fromDate: query.fromDate,
    toDate: query.toDate,
    page: query.page,
    limit: query.limit,
  };
}

export function toListAuditLogsResponseDto(
  res: ListAuditLogsResponse,
): ListAuditLogsResponseDto {
  return {
    items: (res.items ?? []).map((item) => ({
      id: item.id,
      actorUserId: item.actorUserId || undefined,
      action: item.action,
      entityType: item.entityType,
      entityId: item.entityId || undefined,
      changes: parseChanges(item.changesJson),
      ipAddress: item.ipAddress || undefined,
      createdAt: item.createdAt,
    })),
    meta: {
      page: res.page,
      limit: res.limit,
      total: res.total ?? 0,
      totalPages: res.totalPages,
    },
  };
}

function parseChanges(
  changesJson: string | undefined,
): Record<string, unknown> | undefined {
  return changesJson
    ? (JSON.parse(changesJson) as Record<string, unknown>)
    : undefined;
}
