import type {
  KnowledgeDocumentStatus,
  KnowledgeIngestionStatus,
} from '@app/contracts';

/**
 * Database values equal the API names (D-AI-03; migration
 * `20261126090000_platform_knowledge_status_names`). The tables stay so an unknown database
 * value is rejected instead of passed through.
 */
const DB_STATUS: Readonly<Record<KnowledgeDocumentStatus, string>> = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUPERSEDED: 'SUPERSEDED',
};

const DB_INGESTION_STATUS: Readonly<Record<KnowledgeIngestionStatus, string>> =
  {
    NOT_STARTED: 'NOT_STARTED',
    QUEUED: 'QUEUED',
    INDEXING: 'INDEXING',
    INDEXED: 'INDEXED',
    FAILED: 'FAILED',
    REMOVING: 'REMOVING',
    REMOVED: 'REMOVED',
  };

export function toDbStatus(status: KnowledgeDocumentStatus): string {
  return DB_STATUS[status];
}

export function fromDbStatus(value: string): KnowledgeDocumentStatus {
  for (const [api, db] of Object.entries(DB_STATUS)) {
    if (db === value) {
      return api as KnowledgeDocumentStatus;
    }
  }
  throw new Error(`Unknown knowledge document status: ${value}`);
}

export function toDbIngestionStatus(status: KnowledgeIngestionStatus): string {
  return DB_INGESTION_STATUS[status];
}

export function fromDbIngestionStatus(value: string): KnowledgeIngestionStatus {
  for (const [api, db] of Object.entries(DB_INGESTION_STATUS)) {
    if (db === value) {
      return api as KnowledgeIngestionStatus;
    }
  }
  throw new Error(`Unknown knowledge ingestion status: ${value}`);
}

/** The document as the use cases see it (API vocabulary, no Prisma types). */
export interface KnowledgeDocumentRecord {
  readonly id: string;
  readonly documentKey: string;
  readonly versionNo: number;
  readonly title: string;
  readonly documentType: string | undefined;
  readonly sourceAssetKey: string;
  readonly checksum: string;
  readonly status: KnowledgeDocumentStatus;
  readonly ingestionStatus: KnowledgeIngestionStatus;
  readonly lastIngestionError: string | undefined;
  readonly uploadedByUserId: string;
  readonly reviewedByUserId: string | undefined;
  readonly reviewedAt: Date | undefined;
  readonly activatedAt: Date | undefined;
  readonly deactivatedAt: Date | undefined;
  readonly indexedAt: Date | undefined;
  readonly createdAt: Date;
  readonly supersedesDocumentId: string | undefined;
  readonly lightragDocId: string | undefined;
  readonly lightragWorkspace: string;
  /**
   * Counts the index and removal jobs queued for this document (kept in `index_config_json`).
   * It makes the BullMQ job id deterministic per document and request, and lets a worker
   * recognise a stale job.
   */
  readonly requestSeq: number;
}

export const KNOWLEDGE_OBJECT_PREFIX = 'knowledge/documents';

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'text/markdown': 'md',
  'text/plain': 'txt',
};

/** `knowledge/documents/{uuid}/source.{pdf|md|txt}`; nothing user-supplied. */
export function knowledgeObjectKey(
  documentId: string,
  contentType: string,
): string {
  const extension = EXTENSIONS[contentType];
  if (extension === undefined) {
    throw new Error(`Unsupported knowledge content type: ${contentType}`);
  }
  return `${KNOWLEDGE_OBJECT_PREFIX}/${documentId}/source.${extension}`;
}

const OBJECT_KEY_PATTERN =
  /^knowledge\/documents\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/source\.(pdf|md|txt)$/;

/** The document id embedded in a key made by `knowledgeObjectKey`, or undefined. */
export function documentIdOfObjectKey(objectKey: string): string | undefined {
  return OBJECT_KEY_PATTERN.exec(objectKey)?.[1];
}

export function lightragDocId(documentId: string): string {
  return `kd-${documentId}`;
}

/** KNOW-005: only DRAFT, or INACTIVE (re-activation). */
export function canActivate(status: KnowledgeDocumentStatus): boolean {
  return status === 'DRAFT' || status === 'INACTIVE';
}

export type DeactivateDecision =
  /** ACTIVE: switch to INACTIVE and queue the removal. */
  | 'DEACTIVATE'
  /** Already INACTIVE or SUPERSEDED, removal still open or failed: queue it again. */
  | 'RETRY_REMOVAL'
  /** Already INACTIVE or SUPERSEDED and removed: nothing to do (idempotent repeat). */
  | 'NOOP'
  | 'INVALID_STATE';

/** KNOW-006: only ACTIVE is deactivated; a repeat is idempotent. */
export function decideDeactivate(
  status: KnowledgeDocumentStatus,
  ingestionStatus: KnowledgeIngestionStatus,
): DeactivateDecision {
  if (status === 'ACTIVE') {
    return 'DEACTIVATE';
  }
  if (status === 'INACTIVE' || status === 'SUPERSEDED') {
    return ingestionStatus === 'REMOVING' || ingestionStatus === 'FAILED'
      ? 'RETRY_REMOVAL'
      : 'NOOP';
  }
  return 'INVALID_STATE';
}

/** KNOW-007: ACTIVE with FAILED, or ACTIVE with INDEXED when forced. */
export function canReindex(
  status: KnowledgeDocumentStatus,
  ingestionStatus: KnowledgeIngestionStatus,
  force: boolean,
): boolean {
  if (status !== 'ACTIVE') {
    return false;
  }
  return (
    ingestionStatus === 'FAILED' || (force && ingestionStatus === 'INDEXED')
  );
}
