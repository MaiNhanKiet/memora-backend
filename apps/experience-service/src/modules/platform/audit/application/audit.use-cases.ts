import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  AuditLogItem,
  ListAuditLogsRequest,
  ListAuditLogsResponse,
} from '@app/contracts';
import {
  AUDIT_REPOSITORY,
  type AuditEventRecord,
  type AuditRepository,
} from './audit.repository';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

@Injectable()
export class ListAuditLogsUseCase {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly events: AuditRepository,
  ) {}

  async execute(request: ListAuditLogsRequest): Promise<ListAuditLogsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const page = Math.max(1, request.page ?? 1);
    const limit = Math.max(
      1,
      Math.min(MAX_LIMIT, request.limit ?? DEFAULT_LIMIT),
    );
    const { items, total } = await this.events.list({
      actorUserId: optionalUuid(request.actorUserId, 'actorUserId'),
      entityType: request.entityType || undefined,
      entityId: optionalUuid(request.entityId, 'entityId'),
      action: request.action || undefined,
      field: request.field || undefined,
      fromDate: optionalDate(request.fromDate, 'fromDate'),
      toDate: optionalDate(request.toDate, 'toDate'),
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      items: items.map(toAuditLogItem),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }
}

function toAuditLogItem(event: AuditEventRecord): AuditLogItem {
  return {
    id: event.id,
    actorUserId: event.actorUserId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    changesJson:
      event.changes === undefined ? undefined : JSON.stringify(event.changes),
    ipAddress: event.ipAddress,
    createdAt: event.createdAt.toISOString(),
  };
}

function optionalUuid(
  value: string | undefined,
  field: string,
): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!isUUID(value)) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return value.toLowerCase();
}

function optionalDate(
  value: string | undefined,
  field: string,
): Date | undefined {
  if (value === undefined || value === '') return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return date;
}
