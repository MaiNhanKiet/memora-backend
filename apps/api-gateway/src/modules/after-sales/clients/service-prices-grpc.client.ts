import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  CLAIMS_PACKAGE,
  SERVICE_PRICE_SERVICE_NAME,
  type CareService,
  type CareServiceCreateRequest,
  type CareServiceListRequest,
  type CareServiceListResponse,
  type CareServiceUpdateRequest,
  type ServicePriceServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const SERVICE_PRICES_GRPC_CLIENT = 'SERVICE_PRICES_GRPC_CLIENT';

export function servicePricesGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: SERVICE_PRICES_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: CLAIMS_PACKAGE,
    protoFile: 'after-sales/v1/service-price.proto',
    optional: true,
  });
}

/** The price list of the after-sales services. */
@Injectable()
export class ServicePricesGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private services!: ServicePriceServiceClient;

  constructor(
    @Inject(SERVICE_PRICES_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.services = this.grpcClient.getService(SERVICE_PRICE_SERVICE_NAME);
  }

  list(request: CareServiceListRequest): Promise<CareServiceListResponse> {
    return this.unary((metadata) =>
      this.services.listServices(request, metadata),
    );
  }

  create(request: CareServiceCreateRequest): Promise<CareService> {
    return this.unary((metadata) =>
      this.services.createService(request, metadata),
    );
  }

  update(request: CareServiceUpdateRequest): Promise<CareService> {
    return this.unary((metadata) =>
      this.services.updateService(request, metadata),
    );
  }
}
