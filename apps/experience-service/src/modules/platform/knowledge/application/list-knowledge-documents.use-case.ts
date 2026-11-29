import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ListKnowledgeDocumentsRequest,
  ListKnowledgeDocumentsResponse,
} from '@app/contracts';
import { toKnowledgeDocument } from './knowledge-document.mapper';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import {
  optionalDocumentKey,
  optionalDocumentType,
  optionalStatus,
  pagination,
} from './knowledge.validation';

/** KNOW-003. */
@Injectable()
export class ListKnowledgeDocumentsUseCase {
  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
  ) {}

  async execute(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const status = optionalStatus(request.status);
    const documentType = optionalDocumentType(request.documentType);
    const documentKey = optionalDocumentKey(request.documentKey);
    const { page, limit } = pagination(request.page, request.limit);
    const { items, total } = await this.documents.list(
      {
        ...(status === undefined ? {} : { status }),
        ...(documentType === undefined ? {} : { documentType }),
        ...(documentKey === undefined ? {} : { documentKey }),
      },
      page,
      limit,
    );
    return {
      items: items.map((item) => toKnowledgeDocument(item)),
      total,
      page,
      limit,
    };
  }
}
