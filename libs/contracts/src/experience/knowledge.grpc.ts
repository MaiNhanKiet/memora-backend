// gRPC contract for consultation knowledge documents (KNOW-001..007), mirrors
// proto/experience/v1/knowledge.proto (KnowledgeDocumentService).

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export const KNOWLEDGE_DOCUMENT_SERVICE_NAME = 'KnowledgeDocumentService';

/** D-AI-03. API values; the stored `OBSOLETE` column value is shown as `SUPERSEDED`. */
export const KNOWLEDGE_DOCUMENT_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'INACTIVE',
  'SUPERSEDED',
] as const;
export type KnowledgeDocumentStatus =
  (typeof KNOWLEDGE_DOCUMENT_STATUSES)[number];

/** D-AI-03. API values; the stored `PROCESSING` column value is shown as `INDEXING`. */
export const KNOWLEDGE_INGESTION_STATUSES = [
  'NOT_STARTED',
  'QUEUED',
  'INDEXING',
  'INDEXED',
  'FAILED',
  'REMOVING',
  'REMOVED',
] as const;
export type KnowledgeIngestionStatus =
  (typeof KNOWLEDGE_INGESTION_STATUSES)[number];

/** Same list as the Python memora-lightrag service. */
export const KNOWLEDGE_DOCUMENT_TYPES = [
  'ring_guide',
  'gemstone_guide',
  'material_guide',
  'care_guide',
  'size_guide',
  'policy',
  'general',
] as const;
export type KnowledgeDocumentType = (typeof KNOWLEDGE_DOCUMENT_TYPES)[number];

export const KNOWLEDGE_CONTENT_TYPES = [
  'application/pdf',
  'text/markdown',
  'text/plain',
] as const;
export type KnowledgeContentType = (typeof KNOWLEDGE_CONTENT_TYPES)[number];

/** KNOW-001: up to 20 MiB. */
export const KNOWLEDGE_MAX_SIZE_BYTES = 20 * 1024 * 1024;
export const KNOWLEDGE_DOCUMENT_KEY_PATTERN = /^[a-z0-9-]{3,100}$/;
export const KNOWLEDGE_TITLE_MAX_LENGTH = 250;
export const KNOWLEDGE_FILE_NAME_MAX_LENGTH = 255;

export interface KnowledgeDocument {
  id: string;
  documentKey: string;
  versionNo: number;
  title: string;
  documentType: string;
  status: KnowledgeDocumentStatus;
  ingestionStatus: KnowledgeIngestionStatus;
  /** Error code or short message only, never document text. Empty when none. */
  lastIngestionError?: string;
  uploadedBy: string;
  reviewedBy?: string;
  activatedAt?: string;
  deactivatedAt?: string;
  indexedAt?: string;
  createdAt: string;
  supersedesDocumentId?: string;
  /** Presigned GET (300 s). Set by create and get only. */
  sourceUrl?: string;
}

export interface InitiateKnowledgeUploadRequest {
  actor: VerifiedActor;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface InitiateKnowledgeUploadResponse {
  uploadId: string;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
  objectKey: string;
}

export interface CreateKnowledgeDocumentRequest {
  actor: VerifiedActor;
  uploadId: string;
  documentKey: string;
  title: string;
  documentType: string;
  containsNoPersonalData: boolean;
}

export interface ListKnowledgeDocumentsRequest {
  actor: VerifiedActor;
  status?: string;
  documentType?: string;
  documentKey?: string;
  page?: number;
  limit?: number;
}

/** proto3 without loader defaults: an empty list arrives without `items`, zero without `total`. */
export interface ListKnowledgeDocumentsResponse {
  items?: KnowledgeDocument[];
  total?: number;
  page: number;
  limit: number;
}

export interface GetKnowledgeDocumentRequest {
  actor: VerifiedActor;
  documentId: string;
}

/** Activate and deactivate. */
export interface KnowledgeDocumentActionRequest {
  actor: VerifiedActor;
  documentId: string;
}

export interface ReindexKnowledgeDocumentRequest {
  actor: VerifiedActor;
  documentId: string;
  force?: boolean;
}

export interface KnowledgeDocumentServiceHandler {
  initiateKnowledgeUpload(
    request: InitiateKnowledgeUploadRequest,
  ): Promise<InitiateKnowledgeUploadResponse>;
  createKnowledgeDocument(
    request: CreateKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument>;
  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse>;
  getKnowledgeDocument(
    request: GetKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument>;
  activateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument>;
  deactivateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument>;
  reindexKnowledgeDocument(
    request: ReindexKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument>;
}

export interface KnowledgeDocumentServiceClient {
  initiateKnowledgeUpload(
    request: InitiateKnowledgeUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateKnowledgeUploadResponse>;
  createKnowledgeDocument(
    request: CreateKnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
    metadata?: Metadata,
  ): Observable<ListKnowledgeDocumentsResponse>;
  getKnowledgeDocument(
    request: GetKnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  activateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  deactivateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  reindexKnowledgeDocument(
    request: ReindexKnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
}
