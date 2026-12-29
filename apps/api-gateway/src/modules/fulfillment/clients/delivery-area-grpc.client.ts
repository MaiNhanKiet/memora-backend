import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { ERROR_CODES } from '@app/common';
import {
  ADDRESS_LOOKUP_UNAVAILABLE,
  DELIVERY_AREA_SERVICE_NAME,
  FULFILLMENT_PACKAGE,
  type DeliveryAreaServiceClient,
  type GetDeliveryPlaceRequest,
  type ReverseDeliveryAddressRequest,
  type SuggestDeliveryAddressesRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const DELIVERY_AREA_GRPC_CLIENT = 'DELIVERY_AREA_GRPC_CLIENT';

export function deliveryAreaGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: DELIVERY_AREA_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/delivery-area.proto',
    optional: true,
  });
}

@Injectable()
export class DeliveryAreaGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: DeliveryAreaServiceClient;

  constructor(
    config: ConfigService,
    @Inject(DELIVERY_AREA_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<DeliveryAreaServiceClient>(
      DELIVERY_AREA_SERVICE_NAME,
    );
  }

  listWards() {
    return this.unary((metadata) =>
      this.service.listDeliveryWards({}, metadata),
    );
  }

  suggest(request: SuggestDeliveryAddressesRequest) {
    return this.lookup(() =>
      this.unary((metadata) =>
        this.service.suggestDeliveryAddresses(request, metadata),
      ),
    );
  }

  place(request: GetDeliveryPlaceRequest) {
    return this.lookup(() =>
      this.unary((metadata) =>
        this.service.getDeliveryPlace(request, metadata),
      ),
    );
  }

  reverse(request: ReverseDeliveryAddressRequest) {
    return this.lookup(() =>
      this.unary((metadata) =>
        this.service.reverseDeliveryAddress(request, metadata),
      ),
    );
  }

  /** Any 503 of a VietMap-backed lookup carries one stable code the FE falls back on. */
  private async lookup<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error: unknown) {
      if (
        error instanceof HttpException &&
        error.getStatus() === Number(HttpStatus.SERVICE_UNAVAILABLE)
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.SERVICE_UNAVAILABLE,
            code: ERROR_CODES.SERVICE_UNAVAILABLE,
            message: ADDRESS_LOOKUP_UNAVAILABLE,
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw error;
    }
  }
}
