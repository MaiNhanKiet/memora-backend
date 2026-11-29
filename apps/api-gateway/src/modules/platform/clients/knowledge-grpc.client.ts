import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ERROR_CODES, isRecord, isSafePublicMessage } from '@app/common';
import {
  EXPERIENCE_PACKAGE,
  KNOWLEDGE_DOCUMENT_SERVICE_NAME,
  type CreateKnowledgeDocumentRequest,
  type GetKnowledgeDocumentRequest,
  type InitiateKnowledgeUploadRequest,
  type InitiateKnowledgeUploadResponse,
  type KnowledgeDocument,
  type KnowledgeDocumentActionRequest,
  type KnowledgeDocumentServiceClient,
  type ListKnowledgeDocumentsRequest,
  type ListKnowledgeDocumentsResponse,
  type ReindexKnowledgeDocumentRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

export const EXPERIENCE_KNOWLEDGE_GRPC_CLIENT =
  'EXPERIENCE_KNOWLEDGE_GRPC_CLIENT';

export function experienceKnowledgeGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_KNOWLEDGE_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/knowledge.proto',
    optional: true,
  });
}

/**
 * Reasons Experience sends as INVALID_ARGUMENT that the Gateway answers as 422 (the content
 * of a stored upload is wrong), not 400 (the request itself is malformed).
 */
const UNPROCESSABLE_REASONS: readonly string[] = [
  'KNOWLEDGE_UPLOAD_INVALID',
  'KNOWLEDGE_DOCUMENT_EMPTY',
];

@Injectable()
export class KnowledgeGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private knowledgeService!: KnowledgeDocumentServiceClient;

  constructor(
    @Inject(EXPERIENCE_KNOWLEDGE_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.knowledgeService =
      this.grpcClient.getService<KnowledgeDocumentServiceClient>(
        KNOWLEDGE_DOCUMENT_SERVICE_NAME,
      );
  }

  initiateKnowledgeUpload(
    request: InitiateKnowledgeUploadRequest,
  ): Promise<InitiateKnowledgeUploadResponse> {
    return this.unary((metadata) =>
      this.knowledgeService.initiateKnowledgeUpload(request, metadata),
    );
  }

  createKnowledgeDocument(
    request: CreateKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.knowledgeService.createKnowledgeDocument(request, metadata),
    );
  }

  listKnowledgeDocuments(
    request: ListKnowledgeDocumentsRequest,
  ): Promise<ListKnowledgeDocumentsResponse> {
    return this.unary((metadata) =>
      this.knowledgeService.listKnowledgeDocuments(request, metadata),
    );
  }

  getKnowledgeDocument(
    request: GetKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.knowledgeService.getKnowledgeDocument(request, metadata),
    );
  }

  activateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.knowledgeService.activateKnowledgeDocument(request, metadata),
    );
  }

  deactivateKnowledgeDocument(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.knowledgeService.deactivateKnowledgeDocument(request, metadata),
    );
  }

  reindexKnowledgeDocument(
    request: ReindexKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    return this.unary((metadata) =>
      this.knowledgeService.reindexKnowledgeDocument(request, metadata),
    );
  }

  /**
   * INVALID_ARGUMENT with an upload-content reason becomes 422. Everything else (404, 409
   * with the reason as the message, 503) uses the shared mapping.
   */
  protected override mapError(error: unknown): HttpException {
    if (
      isRecord(error) &&
      error.code === GrpcStatus.INVALID_ARGUMENT &&
      typeof error.details === 'string' &&
      isSafePublicMessage(error.details) &&
      UNPROCESSABLE_REASONS.includes(error.details)
    ) {
      return new HttpException(
        {
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: ERROR_CODES.BAD_REQUEST,
          message: error.details,
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return super.mapError(error);
  }
}
