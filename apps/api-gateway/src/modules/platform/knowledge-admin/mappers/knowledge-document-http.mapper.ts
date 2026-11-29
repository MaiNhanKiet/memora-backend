import type {
  InitiateKnowledgeUploadResponse,
  KnowledgeDocument,
} from '@app/contracts';
import type {
  InitiateKnowledgeUploadResponseDto,
  KnowledgeDocumentResponseDto,
} from '../dto/knowledge-document.response.dto';

/** proto3 sends "" for an absent optional string; the HTTP shape uses null. */
function orNull(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

/** Explicit public mapping. No object keys of stored documents, checksums or LightRAG ids. */
export function toKnowledgeDocumentResponse(
  document: KnowledgeDocument,
): KnowledgeDocumentResponseDto {
  const sourceUrl = orNull(document.sourceUrl);
  return {
    id: document.id,
    documentKey: document.documentKey,
    versionNo: document.versionNo,
    title: document.title,
    documentType: orNull(document.documentType),
    status: document.status,
    ingestionStatus: document.ingestionStatus,
    lastIngestionError: orNull(document.lastIngestionError),
    uploadedBy: document.uploadedBy,
    reviewedBy: orNull(document.reviewedBy),
    activatedAt: orNull(document.activatedAt),
    deactivatedAt: orNull(document.deactivatedAt),
    indexedAt: orNull(document.indexedAt),
    createdAt: document.createdAt,
    supersedesDocumentId: orNull(document.supersedesDocumentId),
    ...(sourceUrl === null ? {} : { sourceUrl }),
  };
}

export function toInitiateKnowledgeUploadResponse(
  response: InitiateKnowledgeUploadResponse,
): InitiateKnowledgeUploadResponseDto {
  return {
    uploadId: response.uploadId,
    uploadUrl: response.uploadUrl,
    headers: { ...response.headers },
    expiresAt: response.expiresAt,
    objectKey: response.objectKey,
  };
}
