import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  GetKnowledgeDocumentRequest,
  KnowledgeDocument,
} from '@app/contracts';
import { KNOWLEDGE_CONFIG, type KnowledgeConfig } from './knowledge.config';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';
import { requireDocumentId } from './knowledge.validation';
import { toKnowledgeDocument } from './knowledge-document.mapper';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import {
  KNOWLEDGE_OBJECT_STORAGE_PORT,
  type KnowledgeObjectStoragePort,
} from './knowledge-object-storage.port';
import { presignKnowledgeSource } from './knowledge-source-url';

/**
 * KNOW-004. `sourceUrl` is a presigned GET (300 s) and a credential: never logged. When
 * signing fails the document is still returned and `sourceUrl` is omitted.
 */
@Injectable()
export class GetKnowledgeDocumentUseCase {
  private readonly logger = new Logger(GetKnowledgeDocumentUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(KNOWLEDGE_OBJECT_STORAGE_PORT)
    private readonly storage: KnowledgeObjectStoragePort,
    @Inject(KNOWLEDGE_CONFIG) private readonly config: KnowledgeConfig,
  ) {}

  async execute(
    request: GetKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    requireUserActor(parseVerifiedActor(request.actor));
    const documentId = requireDocumentId(request.documentId);
    const document = await this.documents.findById(documentId);
    if (document === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
    }
    // A storage failure must not hide the document itself: the detail is returned without
    // sourceUrl (the client can retry the read for a fresh link).
    let sourceUrl: string | undefined;
    try {
      sourceUrl = await presignKnowledgeSource(
        this.storage,
        document.sourceAssetKey,
        this.config.downloadUrlTtlSeconds,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Presign failed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
    return toKnowledgeDocument(document, sourceUrl);
  }
}
