import type { KnowledgeDocument } from '@app/contracts';
import type { KnowledgeDocumentRecord } from '../domain/knowledge-document';

/** gRPC shape (KNOW-004). No object key, checksum or LightRAG ids. */
export function toKnowledgeDocument(
  record: KnowledgeDocumentRecord,
  sourceUrl?: string,
): KnowledgeDocument {
  return {
    id: record.id,
    documentKey: record.documentKey,
    versionNo: record.versionNo,
    title: record.title,
    documentType: record.documentType ?? '',
    status: record.status,
    ingestionStatus: record.ingestionStatus,
    ...(record.lastIngestionError === undefined
      ? {}
      : { lastIngestionError: record.lastIngestionError }),
    uploadedBy: record.uploadedByUserId,
    ...(record.reviewedByUserId === undefined
      ? {}
      : { reviewedBy: record.reviewedByUserId }),
    ...(record.activatedAt === undefined
      ? {}
      : { activatedAt: record.activatedAt.toISOString() }),
    ...(record.deactivatedAt === undefined
      ? {}
      : { deactivatedAt: record.deactivatedAt.toISOString() }),
    ...(record.indexedAt === undefined
      ? {}
      : { indexedAt: record.indexedAt.toISOString() }),
    createdAt: record.createdAt.toISOString(),
    ...(record.supersedesDocumentId === undefined
      ? {}
      : { supersedesDocumentId: record.supersedesDocumentId }),
    ...(sourceUrl === undefined ? {} : { sourceUrl }),
  };
}
