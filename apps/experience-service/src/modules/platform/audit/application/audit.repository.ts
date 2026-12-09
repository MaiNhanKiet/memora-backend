export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');

export interface AuditLogRecord {
  readonly id: string;
  readonly actorUserId?: string;
  readonly actorCustomerIdentityId?: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly requestId?: string;
  readonly traceId?: string;
  readonly resultStatus?: string;
  readonly changeSummaryJson?: unknown;
  readonly metadataJson?: unknown;
  readonly ipAddress?: string;
  readonly userAgent?: string;
  readonly createdAt: Date;
}

export interface ListAuditLogsParams {
  readonly actorUserId?: string;
  readonly actorCustomerIdentityId?: string;
  readonly entityType?: string;
  readonly entityId?: string;
  readonly action?: string;
  readonly resultStatus?: string;
  readonly fromDate?: Date;
  readonly toDate?: Date;
  readonly skip: number;
  readonly take: number;
}

export interface CreateAuditLogInput {
  readonly actorUserId?: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly requestId?: string;
  readonly traceId?: string;
  readonly resultStatus?: string;
  readonly changeSummaryJson?: Record<string, unknown>;
  readonly metadataJson?: Record<string, unknown>;
}

/** One queued audit event (`platform-audit` job); `id` is the producer's auditId. */
export interface StoreAuditEventInput {
  readonly id: string;
  readonly createdAt: Date;
  readonly actorUserId?: string;
  readonly actorCustomerIdentityId?: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly requestId?: string;
  readonly traceId?: string;
  readonly resultStatus: string;
  readonly changeSummaryJson: Record<string, unknown>;
  readonly metadataJson: Record<string, unknown>;
  readonly ipAddress?: string;
  readonly userAgent?: string;
}

export interface AuditRepository {
  listAuditLogs(params: ListAuditLogsParams): Promise<{
    readonly items: readonly AuditLogRecord[];
    readonly total: number;
  }>;
  createAuditLog(data: CreateAuditLogInput): Promise<AuditLogRecord>;
  /** Inserts the event unless a row with the same id exists; false for a duplicate. */
  storeAuditEvent(data: StoreAuditEventInput): Promise<boolean>;
  /** Deletes at most `limit` rows created before `cutoff`, oldest first; returns the count. */
  deleteCreatedBefore(cutoff: Date, limit: number): Promise<number>;
}
