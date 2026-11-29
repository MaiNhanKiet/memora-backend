import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  KNOWLEDGE_MAX_SIZE_BYTES,
  type CreateKnowledgeDocumentRequest,
  type KnowledgeDocument,
} from '@app/contracts';
import {
  documentIdOfObjectKey,
  type KnowledgeDocumentRecord,
} from '../domain/knowledge-document';
import { verifyKnowledgeUploadToken } from '../domain/knowledge-upload-token';
import {
  checkKnowledgeContent,
  sameMediaType,
  sha256Hex,
} from './knowledge-content';
import { toKnowledgeDocument } from './knowledge-document.mapper';
import { presignKnowledgeSource } from './knowledge-source-url';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  KnowledgeDocumentDuplicateError,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import {
  KNOWLEDGE_OBJECT_STORAGE_PORT,
  ObjectTooLargeError,
  type KnowledgeObjectStoragePort,
  type ObjectHead,
} from './knowledge-object-storage.port';
import { KNOWLEDGE_CONFIG, type KnowledgeConfig } from './knowledge.config';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';
import {
  requireDocumentKey,
  requireDocumentType,
  requirePersonalDataConfirmation,
  requireTitle,
  requireUploadId,
} from './knowledge.validation';

/**
 * KNOW-002. Verifies the upload token (signature, expiry, same uploader), reads the object,
 * stores its SHA-256 and inserts a DRAFT as the next version of the key, linked to the
 * ACTIVE version it will replace. A bad upload is a 404 (unknown) or 422 (wrong content).
 */
@Injectable()
export class CreateKnowledgeDocumentUseCase {
  private readonly logger = new Logger(CreateKnowledgeDocumentUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(KNOWLEDGE_OBJECT_STORAGE_PORT)
    private readonly storage: KnowledgeObjectStoragePort,
    @Inject(KNOWLEDGE_CONFIG) private readonly config: KnowledgeConfig,
  ) {}

  async execute(
    request: CreateKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const uploadId = requireUploadId(request.uploadId);
    const documentKey = requireDocumentKey(request.documentKey);
    const title = requireTitle(request.title);
    const documentType = requireDocumentType(request.documentType);
    requirePersonalDataConfirmation(request.containsNoPersonalData);
    const secret = this.config.uploadTokenSecret;
    if (secret === undefined) {
      throw knowledgeErrors.unavailable(KnowledgeReason.NOT_CONFIGURED);
    }

    // Unknown, tampered, expired or somebody else's token: one answer, nothing leaks.
    const claims = verifyKnowledgeUploadToken(
      uploadId,
      secret,
      Math.floor(Date.now() / 1000),
    );
    const documentId =
      claims === undefined
        ? undefined
        : documentIdOfObjectKey(claims.objectKey);
    if (
      claims === undefined ||
      documentId === undefined ||
      claims.uploaderUserId.toLowerCase() !== actor.userId.toLowerCase()
    ) {
      throw knowledgeErrors.notFound(KnowledgeReason.UPLOAD_NOT_FOUND);
    }
    const key = claims.objectKey;

    const bytes = await this.readVerifiedObject(
      key,
      claims.contentType,
      claims.sizeBytes,
    );

    let created: KnowledgeDocumentRecord;
    try {
      created = await this.documents.withKeyLock(documentKey, async (tx) => {
        const last = await tx.lastVersionNo(documentKey);
        const active = await tx.findActiveOfKey(documentKey);
        return tx.insert({
          id: documentId,
          documentKey,
          versionNo: last + 1,
          title,
          documentType,
          sourceAssetKey: key,
          checksum: sha256Hex(bytes),
          uploadedByUserId: actor.userId,
          supersedesDocumentId: active?.id,
        });
      });
    } catch (error: unknown) {
      if (error instanceof KnowledgeDocumentDuplicateError) {
        throw knowledgeErrors.conflict(KnowledgeReason.DOCUMENT_DUPLICATE);
      }
      throw error;
    }
    this.logger.log(
      `Knowledge document created: id=${created.id} key=${documentKey} version=${created.versionNo}`,
    );
    return toKnowledgeDocument(created, await this.sourceUrl(key));
  }

  /**
   * HEAD, then read, then compare with what initiate declared. A missing object is a 404
   * (PUT again); any other mismatch removes the object (422, start over with initiate).
   */
  private async readVerifiedObject(
    key: string,
    contentType: string,
    sizeBytes: number,
  ): Promise<Uint8Array> {
    let head: ObjectHead | undefined;
    try {
      head = await this.storage.headObject(key);
    } catch (error: unknown) {
      this.logger.error(`Reading upload failed: ${describe(error)}`);
      throw knowledgeErrors.unavailable(KnowledgeReason.STORAGE_UNAVAILABLE);
    }
    if (head === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.UPLOAD_NOT_FOUND);
    }
    if (
      head.sizeBytes !== sizeBytes ||
      !sameMediaType(head.contentType, contentType)
    ) {
      await this.discard(key);
      throw knowledgeErrors.invalid(KnowledgeReason.UPLOAD_INVALID);
    }

    let bytes: Uint8Array | undefined;
    try {
      bytes = await this.storage.getObject(key, KNOWLEDGE_MAX_SIZE_BYTES);
    } catch (error: unknown) {
      if (error instanceof ObjectTooLargeError) {
        await this.discard(key);
        throw knowledgeErrors.invalid(KnowledgeReason.UPLOAD_INVALID);
      }
      this.logger.error(`Reading upload failed: ${describe(error)}`);
      throw knowledgeErrors.unavailable(KnowledgeReason.STORAGE_UNAVAILABLE);
    }
    if (bytes === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.UPLOAD_NOT_FOUND);
    }
    if (bytes.byteLength !== sizeBytes) {
      await this.discard(key);
      throw knowledgeErrors.invalid(KnowledgeReason.UPLOAD_INVALID);
    }
    const check = checkKnowledgeContent(contentType, bytes);
    if (check !== 'OK') {
      await this.discard(key);
      throw knowledgeErrors.invalid(
        check === 'EMPTY'
          ? KnowledgeReason.DOCUMENT_EMPTY
          : KnowledgeReason.UPLOAD_INVALID,
      );
    }
    return bytes;
  }

  private async discard(key: string): Promise<void> {
    try {
      await this.storage.deleteObject(key);
    } catch (error: unknown) {
      this.logger.warn(`Invalid upload was not deleted: ${describe(error)}`);
    }
  }

  /** Best effort: a storage outage must not hide a document that was just created. */
  private async sourceUrl(key: string): Promise<string | undefined> {
    try {
      return await presignKnowledgeSource(
        this.storage,
        key,
        this.config.downloadUrlTtlSeconds,
      );
    } catch {
      return undefined;
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
