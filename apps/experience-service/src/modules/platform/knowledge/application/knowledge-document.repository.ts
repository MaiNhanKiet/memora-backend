import type {
  KnowledgeDocumentStatus,
  KnowledgeFailureReason,
} from '@app/contracts';

export const KNOWLEDGE_DOCUMENT_REPOSITORY = Symbol(
  'KNOWLEDGE_DOCUMENT_REPOSITORY',
);

export interface StoredDocument {
  readonly id: string;
  readonly title: string;
  readonly status: KnowledgeDocumentStatus;
  /** Set as long as the index has, or may have, the document. */
  readonly lightragDocId?: string;
  readonly file: {
    readonly assetId: string;
    readonly storageKey: string;
    readonly fileName: string;
    readonly mimeType: string;
    readonly sizeBytes: number;
  };
  readonly uploadedByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface DocumentFilter {
  readonly status?: KnowledgeDocumentStatus;
  readonly search?: string;
}

/** What a person does to a document; `action` is its name in the audit log. */
export interface StatusChange {
  readonly action: string;
  readonly from: readonly KnowledgeDocumentStatus[];
  readonly to: KnowledgeDocumentStatus;
}

export interface KnowledgeDocumentRepository {
  find(documentId: string): Promise<StoredDocument | undefined>;
  /** Newest first. */
  list(
    filter: DocumentFilter,
    page: number,
    limit: number,
  ): Promise<{ items: StoredDocument[]; total: number }>;
  isFileUsed(assetId: string): Promise<boolean>;
  /** PROCESSING or ACTIVE, with a file of exactly this size. */
  inUseOfSize(sizeBytes: number): Promise<StoredDocument[]>;
  /** Why each of these failed the last time. One query. */
  failureReasons(
    documentIds: readonly string[],
  ): Promise<Map<string, KnowledgeFailureReason>>;

  /** PROCESSING. Two calls with the same file make one document. */
  create(document: {
    readonly title: string;
    readonly assetId: string;
    readonly actorUserId: string;
  }): Promise<StoredDocument | 'FILE_USED' | 'FILE_GONE'>;
  change(
    documentId: string,
    change: StatusChange,
    actorUserId: string,
  ): Promise<StoredDocument | 'NOT_FOUND' | 'WRONG_STATUS'>;

  /**
   * Writes the id a PROCESSING document will have in the index, before the index gets it: after a crash
   * the row still says what to clean up. False: another worker was first.
   */
  claim(
    documentId: string,
    before: string | undefined,
    lightragDocId: string,
  ): Promise<boolean>;
  /** PROCESSING to ACTIVE. False: it is not this attempt's document any more. */
  finish(documentId: string, lightragDocId: string): Promise<boolean>;
  /** PROCESSING to FAILED. The id stays until the index is clean. */
  fail(
    documentId: string,
    lightragDocId: string | undefined,
    reason: KnowledgeFailureReason,
  ): Promise<boolean>;
  /** The index does not have it any more. Only of an INACTIVE or FAILED document. */
  forget(documentId: string, lightragDocId: string): Promise<void>;
  /** Those with work left that nobody touched since `before`. */
  unfinished(before: Date, limit: number): Promise<string[]>;
}
