import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  EXPERIENCE_PACKAGE,
  KNOWLEDGE_DOCUMENT_SERVICE_NAME,
  KNOWLEDGE_REASONS,
  type AddKnowledgeDocumentRequest,
  type KnowledgeDocument,
  type KnowledgeDocumentRequest,
  type KnowledgeDocumentServiceClient,
  type ListKnowledgeDocumentsRequest,
  type ListKnowledgeDocumentsResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const KNOWLEDGE_GRPC_CLIENT = 'KNOWLEDGE_GRPC_CLIENT';

/** The whole file is read once, up to 20 MB. */
const ADD_TIMEOUT_MS = 30_000;

export function knowledgeGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: KNOWLEDGE_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/knowledge.proto',
    optional: true,
  });
}

@Injectable()
export class KnowledgeGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private documents!: KnowledgeDocumentServiceClient;

  constructor(
    @Inject(KNOWLEDGE_GRPC_CLIENT) private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        KNOWLEDGE_REASONS.QUEUE_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.documents = this.grpcClient.getService(
      KNOWLEDGE_DOCUMENT_SERVICE_NAME,
    );
  }

  add(request: AddKnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.unary(
      (metadata) => this.documents.addKnowledgeDocument(request, metadata),
      ADD_TIMEOUT_MS,
    );
  }

  list(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse> {
    return this.unary((metadata) =>
      this.documents.listKnowledgeDocuments(request, metadata),
    );
  }

  get(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.documents.getKnowledgeDocument(request, metadata),
    );
  }

  activate(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.documents.activateKnowledgeDocument(request, metadata),
    );
  }

  deactivate(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.documents.deactivateKnowledgeDocument(request, metadata),
    );
  }

  reindex(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.documents.reindexKnowledgeDocument(request, metadata),
    );
  }
}
