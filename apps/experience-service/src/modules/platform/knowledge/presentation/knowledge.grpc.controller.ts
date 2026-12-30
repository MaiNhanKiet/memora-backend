import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  KNOWLEDGE_DOCUMENT_SERVICE_NAME,
  type AddKnowledgeDocumentRequest,
  type KnowledgeDocument,
  type KnowledgeDocumentRequest,
  type ListKnowledgeDocumentsRequest,
  type ListKnowledgeDocumentsResponse,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { KnowledgeDocumentsUseCases } from '../application/knowledge-documents.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class KnowledgeGrpcController {
  constructor(private readonly documents: KnowledgeDocumentsUseCases) {}

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'AddKnowledgeDocument')
  addKnowledgeDocument(
    request: AddKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.documents.add(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ListKnowledgeDocuments')
  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse> {
    return this.documents.list(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'GetKnowledgeDocument')
  getKnowledgeDocument(
    request: KnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.documents.get(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ActivateKnowledgeDocument')
  activateKnowledgeDocument(
    request: KnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.documents.activate(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'DeactivateKnowledgeDocument')
  deactivateKnowledgeDocument(
    request: KnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.documents.deactivate(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ReindexKnowledgeDocument')
  reindexKnowledgeDocument(
    request: KnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.documents.reindex(request);
  }
}
