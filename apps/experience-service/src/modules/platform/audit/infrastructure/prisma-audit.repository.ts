import { Injectable } from '@nestjs/common';
import type { AuditChanges } from '@app/contracts';
import {
  Prisma,
  type audit_events,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  AuditEventInput,
  AuditEventRecord,
  AuditRepository,
  ListAuditEventsParams,
} from '../application/audit.repository';
import { auditEventData } from './audit-event.data';

function toRecord(row: audit_events): AuditEventRecord {
  return {
    id: row.id,
    actorUserId: row.actor_user_id ?? undefined,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id ?? undefined,
    changes: (row.changes as AuditChanges | null) ?? undefined,
    ipAddress: row.ip_address ?? undefined,
    createdAt: row.created_at,
  };
}

export function toAuditEventsWhere(
  params: ListAuditEventsParams,
): Prisma.audit_eventsWhereInput {
  return {
    actor_user_id: params.actorUserId,
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    ...(params.field !== undefined && {
      changes: { path: [params.field], not: Prisma.AnyNull },
    }),
    ...((params.fromDate !== undefined || params.toDate !== undefined) && {
      created_at: { gte: params.fromDate, lte: params.toDate },
    }),
  };
}

@Injectable()
export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: ListAuditEventsParams): Promise<{
    readonly items: readonly AuditEventRecord[];
    readonly total: number;
  }> {
    const where = toAuditEventsWhere(params);
    const [rows, total] = await Promise.all([
      this.prisma.audit_events.findMany({
        where,
        skip: params.skip,
        take: params.take,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.audit_events.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  async store(
    event: AuditEventInput & { readonly id: string },
  ): Promise<boolean> {
    try {
      return await this.insert(event);
    } catch (error: unknown) {
      // The actor is gone: a guest row is deleted when it is merged into an account, and its
      // last event may arrive after that. The event stays, without the actor.
      if (event.actorUserId !== undefined && isForeignKeyViolation(error)) {
        return this.insert({ ...event, actorUserId: undefined });
      }
      throw error;
    }
  }

  private async insert(event: AuditEventInput): Promise<boolean> {
    const { count } = await this.prisma.audit_events.createMany({
      data: [auditEventData(event)],
      skipDuplicates: true,
    });
    return count === 1;
  }
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2003'
  );
}
