import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  KNOWLEDGE_DOCUMENT_SERVICE_NAME,
  type CreateKnowledgeDocumentRequest,
  type GetKnowledgeDocumentRequest,
  type InitiateKnowledgeUploadRequest,
  type InitiateKnowledgeUploadResponse,
  type KnowledgeDocument,
  type KnowledgeDocumentActionRequest,
  type KnowledgeDocumentServiceHandler,
  type ListKnowledgeDocumentsRequest,
  type ListKnowledgeDocumentsResponse,
  type ReindexKnowledgeDocumentRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { ActivateKnowledgeDocumentUseCase } from '../application/activate-knowledge-document.use-case';
import { CreateKnowledgeDocumentUseCase } from '../application/create-knowledge-document.use-case';
import { DeactivateKnowledgeDocumentUseCase } from '../application/deactivate-knowledge-document.use-case';
import { GetKnowledgeDocumentUseCase } from '../application/get-knowledge-document.use-case';
import { InitiateKnowledgeUploadUseCase } from '../application/initiate-knowledge-upload.use-case';
import { ListKnowledgeDocumentsUseCase } from '../application/list-knowledge-documents.use-case';
import { ReindexKnowledgeDocumentUseCase } from '../application/reindex-knowledge-document.use-case';

/** Thin gRPC adapter. Actor parsing and every rule live in the use cases. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class KnowledgeGrpcController implements KnowledgeDocumentServiceHandler {
  constructor(
    private readonly initiateUpload: InitiateKnowledgeUploadUseCase,
    private readonly createDocument: CreateKnowledgeDocumentUseCase,
    private readonly listDocuments: ListKnowledgeDocumentsUseCase,
    private readonly getDocument: GetKnowledgeDocumentUseCase,
    private readonly activateDocument: ActivateKnowledgeDocumentUseCase,
    private readonly deactivateDocument: DeactivateKnowledgeDocumentUseCase,
    private readonly reindexDocument: ReindexKnowledgeDocumentUseCase,
  ) {}

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'InitiateKnowledgeUpload')
  initiateKnowledgeUpload(
    request: InitiateKnowledgeUploadRequest,
  ): Promise<InitiateKnowledgeUploadResponse> {
    return this.initiateUpload.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'CreateKnowledgeDocument')
  createKnowledgeDocument(
    request: CreateKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.createDocument.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ListKnowledgeDocuments')
  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse> {
    return this.listDocuments.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'GetKnowledgeDocument')
  getKnowledgeDocument(
    request: GetKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.getDocument.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ActivateKnowledgeDocument')
  activateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    return this.activateDocument.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'DeactivateKnowledgeDocument')
  deactivateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    return this.deactivateDocument.execute(request);
  }

  @GrpcMethod(KNOWLEDGE_DOCUMENT_SERVICE_NAME, 'ReindexKnowledgeDocument')
  reindexKnowledgeDocument(
    request: ReindexKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.reindexDocument.execute(request);
  }
}
