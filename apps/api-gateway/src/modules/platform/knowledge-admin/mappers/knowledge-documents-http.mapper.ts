import type { KnowledgeDocument } from '@app/contracts';
import type {
  KnowledgeDocumentDetailDto,
  KnowledgeDocumentDto,
} from '../dto/knowledge-documents.dto';

/** `names`: full names by user id. */
export function toKnowledgeDocumentDto(
  document: KnowledgeDocument,
  names: ReadonlyMap<string, string>,
): KnowledgeDocumentDto {
  const { file } = document;
  return {
    documentId: document.documentId,
    title: document.title,
    status: document.status,
    failureReason: document.failureReason ?? null,
    file: {
      assetId: file.assetId,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: Number(file.sizeBytes),
    },
    uploadedByUserId: document.uploadedByUserId,
    uploadedByName: names.get(document.uploadedByUserId) ?? null,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

export function toKnowledgeDocumentDetailDto(
  document: KnowledgeDocument,
  names: ReadonlyMap<string, string>,
): KnowledgeDocumentDetailDto {
  const { file, ...answer } = toKnowledgeDocumentDto(document, names);
  const { url, expiresAt } = document.file;
  return {
    ...answer,
    file: { ...file, url: url ?? null, expiresAt: expiresAt ?? null },
  };
}
