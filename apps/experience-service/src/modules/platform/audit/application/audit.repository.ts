import type { AuditChanges } from '@app/contracts';

export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');

/** One important action, ready to be stored. `id` and `createdAt` default to now. */
export interface AuditEventInput {
  readonly id?: string;
  readonly actorUserId?: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly changes?: AuditChanges;
  readonly ipAddress?: string;
  readonly createdAt?: Date;
}

export interface AuditEventRecord extends AuditEventInput {
  readonly id: string;
  readonly createdAt: Date;
}

export interface ListAuditEventsParams {
  readonly actorUserId?: string;
  readonly entityType?: string;
  readonly entityId?: string;
  readonly action?: string;
  /** Only events whose `changes` contain this name. */
  readonly field?: string;
  readonly fromDate?: Date;
  readonly toDate?: Date;
  readonly skip: number;
  readonly take: number;
}

/** Append only: there is no update and no delete. */
export interface AuditRepository {
  list(params: ListAuditEventsParams): Promise<{
    readonly items: readonly AuditEventRecord[];
    readonly total: number;
  }>;
  /** Stores the event unless its id exists; false for a repeat. */
  store(event: AuditEventInput & { readonly id: string }): Promise<boolean>;
}
