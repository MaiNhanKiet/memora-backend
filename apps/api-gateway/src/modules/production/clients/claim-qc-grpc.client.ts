import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PRODUCTION_PACKAGE,
  PRODUCTION_SERVICE_NAME,
  type ProductionServiceClient,
  type RecordFinalQcRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const CLAIM_QC_GRPC_CLIENT = 'CLAIM_QC_GRPC_CLIENT';

export function claimQcGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: CLAIM_QC_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PRODUCTION_PACKAGE,
    protoFile: 'operations/v1/production.proto',
    optional: true,
  });
}

/** The check of a claim is still the old one, until the claims are moved to V3. */
@Injectable()
export class ClaimQcGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: ProductionServiceClient;

  constructor(
    config: ConfigService,
    @Inject(CLAIM_QC_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<ProductionServiceClient>(
      PRODUCTION_SERVICE_NAME,
    );
  }

  recordFinalQc(request: RecordFinalQcRequest) {
    return this.unary((metadata) =>
      this.service.recordFinalQc(request, metadata),
    );
  }
}
