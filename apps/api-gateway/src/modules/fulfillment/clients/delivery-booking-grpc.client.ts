import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DELIVERY_BOOKING_SERVICE_NAME,
  DELIVERY_REASONS,
  FULFILLMENT_PACKAGE,
  SETTING_REASONS,
  WORK_ORDER_REASONS,
  type DeliveryBookingServiceClient,
  type DeliveryDayChooseRequest,
  type DeliverySlotListRequest,
  type DeliverySlotListResponse,
  type OrderDelivery,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const DELIVERY_BOOKING_GRPC_CLIENT = 'DELIVERY_BOOKING_GRPC_CLIENT';

/** Settings, IAM and OSRM are asked, 3 s each at most, and up to a year of days is planned. */
const PLANNING_TIMEOUT_MS = 15_000;

export function deliveryBookingGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: DELIVERY_BOOKING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/delivery-booking.proto',
    optional: true,
  });
}

/** Free delivery days, and picking one. */
@Injectable()
export class DeliveryBookingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private bookings!: DeliveryBookingServiceClient;

  constructor(
    @Inject(DELIVERY_BOOKING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        DELIVERY_REASONS.ROUTE_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
        WORK_ORDER_REASONS.STAFF_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.bookings = this.grpcClient.getService(DELIVERY_BOOKING_SERVICE_NAME);
  }

  listSlots(
    request: DeliverySlotListRequest,
  ): Promise<DeliverySlotListResponse> {
    return this.unary(
      (metadata) => this.bookings.listDeliverySlots(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  chooseDay(request: DeliveryDayChooseRequest): Promise<OrderDelivery> {
    return this.unary(
      (metadata) => this.bookings.chooseDeliveryDay(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }
}
