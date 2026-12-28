import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DESIGN_PACKAGE,
  DESIGN_SERVICE_NAME,
  SETTING_REASONS,
  type CustomRingEstimate,
  type CustomRingEstimateRequest,
  type Design,
  type DesignCreateRequest,
  type DesignListRequest,
  type DesignRequest,
  type DesignServiceClient,
  type DesignUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const DESIGN_GRPC_CLIENT = 'DESIGN_GRPC_CLIENT';

export function designGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: DESIGN_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: DESIGN_PACKAGE,
    protoFile: 'design/v1/design.proto',
    optional: true,
  });
}

@Injectable()
export class DesignGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: DesignServiceClient;

  constructor(
    @Inject(DESIGN_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [SETTING_REASONS.UNAVAILABLE],
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<DesignServiceClient>(DESIGN_SERVICE_NAME);
  }

  listDesigns(
    request: DesignListRequest,
  ): Promise<PaginatedGrpcResult<Design>> {
    return this.unary((metadata) =>
      this.service.listDesigns(request, metadata),
    );
  }

  createDesign(request: DesignCreateRequest): Promise<Design> {
    return this.unary((metadata) =>
      this.service.createDesign(request, metadata),
    );
  }

  getDesign(request: DesignRequest): Promise<Design> {
    return this.unary((metadata) => this.service.getDesign(request, metadata));
  }

  updateDesign(request: DesignUpdateRequest): Promise<Design> {
    return this.unary((metadata) =>
      this.service.updateDesign(request, metadata),
    );
  }

  async deleteDesign(request: DesignRequest): Promise<void> {
    await this.unary((metadata) =>
      this.service.deleteDesign(request, metadata),
    );
  }

  estimateCustomRing(
    request: CustomRingEstimateRequest,
  ): Promise<CustomRingEstimate> {
    return this.unary((metadata) =>
      this.service.estimateCustomRing(request, metadata),
    );
  }
}
