import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PRICE_SERVICE_NAME,
  PRICING_PACKAGE,
  type PaginatedGrpcResult,
  type PriceEstimate,
  type PriceEstimateRequest,
  type PriceItem,
  type PriceItemCreateRequest,
  type PriceItemListRequest,
  type PriceServiceClient,
  type PriceVersion,
  type PriceVersionCreateRequest,
  type PriceVersionListRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const COMMERCE_PRICING_GRPC_CLIENT = 'COMMERCE_PRICING_GRPC_CLIENT';

export function commercePricingGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: COMMERCE_PRICING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PRICING_PACKAGE,
    protoFile: 'pricing/v1/pricing.proto',
    optional: true,
  });
}

@Injectable()
export class PricingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PriceServiceClient;

  constructor(
    @Inject(COMMERCE_PRICING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<PriceServiceClient>(PRICE_SERVICE_NAME);
  }

  estimatePrice(request: PriceEstimateRequest): Promise<PriceEstimate> {
    return this.unary((metadata) =>
      this.service.estimatePrice(request, metadata),
    );
  }

  listPriceItems(
    request: PriceItemListRequest,
  ): Promise<PaginatedGrpcResult<PriceItem>> {
    return this.unary((metadata) =>
      this.service.listPriceItems(request, metadata),
    );
  }

  createPriceItem(request: PriceItemCreateRequest): Promise<PriceItem> {
    return this.unary((metadata) =>
      this.service.createPriceItem(request, metadata),
    );
  }

  listPriceVersions(
    request: PriceVersionListRequest,
  ): Promise<PaginatedGrpcResult<PriceVersion>> {
    return this.unary((metadata) =>
      this.service.listPriceVersions(request, metadata),
    );
  }

  createPriceVersion(
    request: PriceVersionCreateRequest,
  ): Promise<PriceVersion> {
    return this.unary((metadata) =>
      this.service.createPriceVersion(request, metadata),
    );
  }
}
