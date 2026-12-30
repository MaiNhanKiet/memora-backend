// gRPC contract of the documents of the advice chat, mirrors proto/experience/v1/knowledge.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const KNOWLEDGE_DOCUMENT_SERVICE_NAME = 'KnowledgeDocumentService';

/** The chat answers only from ACTIVE. */
export const KNOWLEDGE_DOCUMENT_STATUSES = [
  'PROCESSING',
  'ACTIVE',
  'FAILED',
  'INACTIVE',
] as const;
export type KnowledgeDocumentStatus =
  (typeof KNOWLEDGE_DOCUMENT_STATUSES)[number];

/** What the Python service can read. A Word file is not among them. */
export const KNOWLEDGE_MIME_TYPES: readonly string[] = [
  'application/pdf',
  'text/markdown',
  'text/plain',
];

/** Room for the id that is put behind the title in the index, which takes 250 characters. */
export const KNOWLEDGE_TITLE_MAX_LENGTH = 200;
export const KNOWLEDGE_SEARCH_MAX_LENGTH = 100;

/** Why a document is FAILED. */
export const KNOWLEDGE_FAILURE_REASONS = [
  /** The file has no text, for example a scan. */
  'DOCUMENT_EMPTY',
  'DOCUMENT_UNREADABLE',
  'DOCUMENT_TOO_LARGE',
  /** The index does not find the file in its bucket. */
  'OBJECT_NOT_FOUND',
  'STORAGE_UNAVAILABLE',
  'STORAGE_ACCESS_DENIED',
  'INDEX_UNAVAILABLE',
  'LLM_UNAVAILABLE',
  'LIGHTRAG_UNAVAILABLE',
  'LIGHTRAG_TIMEOUT',
  'LIGHTRAG_UNAUTHORIZED',
  /** Everything else. */
  'INDEXING_FAILED',
] as const;
export type KnowledgeFailureReason = (typeof KNOWLEDGE_FAILURE_REASONS)[number];

export const KNOWLEDGE_REASONS = {
  /** 404. */
  NOT_FOUND: 'KNOWLEDGE_DOCUMENT_NOT_FOUND',
  /** 400 with details. */
  INVALID: 'KNOWLEDGE_DOCUMENT_INVALID',
  /** 409: one file belongs to one document. */
  FILE_USED: 'KNOWLEDGE_FILE_USED',
  /** 409: a PROCESSING or ACTIVE document has this content; the index takes it once. */
  CONTENT_EXISTS: 'KNOWLEDGE_CONTENT_EXISTS',
  /** 409: not from this status. */
  WRONG_STATUS: 'KNOWLEDGE_WRONG_STATUS',
  /** 503: QUEUE_REDIS_* is not set, so nothing would ever be indexed. */
  QUEUE_UNAVAILABLE: 'KNOWLEDGE_QUEUE_UNAVAILABLE',
} as const;

export interface KnowledgeFile {
  assetId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  /** Ten minutes. Only of one document; absent when the file service does not answer. */
  url?: string;
  expiresAt?: string;
}

export interface KnowledgeDocument {
  documentId: string;
  title: string;
  status: KnowledgeDocumentStatus;
  /** Only when FAILED. */
  failureReason?: KnowledgeFailureReason;
  file: KnowledgeFile;
  uploadedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface AddKnowledgeDocumentRequest {
  actor: VerifiedActor;
  title: string;
  /** A DOCUMENT this person uploaded. */
  assetId: string;
  containsNoPersonalData: boolean;
}

export interface ListKnowledgeDocumentsRequest {
  status?: KnowledgeDocumentStatus;
  /** In the title. */
  search?: string;
  page: number;
  limit: number;
}

/** Newest first. An empty list and 0 are not on the wire. */
export interface ListKnowledgeDocumentsResponse {
  items?: KnowledgeDocument[];
  total?: number;
}

export interface KnowledgeDocumentRequest {
  actor: VerifiedActor;
  documentId: string;
}

export interface KnowledgeDocumentServiceClient {
  addKnowledgeDocument(
    request: AddKnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
    metadata?: Metadata,
  ): Observable<ListKnowledgeDocumentsResponse>;
  getKnowledgeDocument(
    request: KnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  activateKnowledgeDocument(
    request: KnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  deactivateKnowledgeDocument(
    request: KnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
  reindexKnowledgeDocument(
    request: KnowledgeDocumentRequest,
    metadata?: Metadata,
  ): Observable<KnowledgeDocument>;
}
