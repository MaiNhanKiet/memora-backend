import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PRODUCTION_SERVICE_NAME,
  type ProductionServiceClient,
  type ApplyFinalQcDispositionRequest,
  type ListFinalQcQueueRequest,
  type RecordFinalQcRequest,
  type CreateFinalQcEvidenceUploadsRequest,
  type ListAttemptFinalQcResultsRequest,
  type ResolveProductionExceptionRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const PRODUCTION_GRPC_CLIENT = 'PRODUCTION_GRPC_CLIENT';

@Injectable()
export class FinalQcGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: ProductionServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PRODUCTION_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<ProductionServiceClient>(
      PRODUCTION_SERVICE_NAME,
    );
  }

  listFinalQcQueue(request: ListFinalQcQueueRequest) {
    return this.unary((metadata) =>
      this.service.listFinalQcQueue(request, metadata),
    );
  }

  applyFinalQcDisposition(request: ApplyFinalQcDispositionRequest) {
    return this.unary((metadata) =>
      this.service.applyFinalQcDisposition(request, metadata),
    );
  }

  createFinalQcEvidenceUploads(request: CreateFinalQcEvidenceUploadsRequest) {
    return this.unary((metadata) =>
      this.service.createFinalQcEvidenceUploads(request, metadata),
    );
  }

  listAttemptFinalQcResults(request: ListAttemptFinalQcResultsRequest) {
    return this.unary((metadata) =>
      this.service.listAttemptFinalQcResults(request, metadata),
    );
  }

  recordFinalQc(request: RecordFinalQcRequest) {
    return this.unary((metadata) =>
      this.service.recordFinalQc(request, metadata),
    );
  }

  resolveProductionException(request: ResolveProductionExceptionRequest) {
    return this.unary((metadata) =>
      this.service.resolveProductionException(request, metadata),
    );
  }
}
