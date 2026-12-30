import type { KnowledgeDocument } from '@app/contracts';
import type {
  KnowledgeDocumentDetailDto,
  KnowledgeDocumentDto,
} from '../dto/knowledge-documents.dto';

export function toKnowledgeDocumentDto(
  document: KnowledgeDocument,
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
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

export function toKnowledgeDocumentDetailDto(
  document: KnowledgeDocument,
): KnowledgeDocumentDetailDto {
  const { file, ...answer } = toKnowledgeDocumentDto(document);
  const { url, expiresAt } = document.file;
  return {
    ...answer,
    file: { ...file, url: url ?? null, expiresAt: expiresAt ?? null },
  };
}
