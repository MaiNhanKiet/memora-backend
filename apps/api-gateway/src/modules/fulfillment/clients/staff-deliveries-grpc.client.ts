import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  FULFILLMENT_PACKAGE,
  SETTING_REASONS,
  SHIPPER_TRIP_REASONS,
  STAFF_DELIVERY_SERVICE_NAME,
  type PaginatedGrpcResult,
  type StaffDelivery,
  type StaffDeliveryCancelRequest,
  type StaffDeliveryListRequest,
  type StaffDeliveryRequest,
  type StaffDeliveryReturnRequest,
  type StaffDeliveryServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const STAFF_DELIVERIES_GRPC_CLIENT = 'STAFF_DELIVERIES_GRPC_CLIENT';

/** A change waits for others who plan trips at the same time. */
const PLANNING_TIMEOUT_MS = 15_000;

export function staffDeliveriesGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: STAFF_DELIVERIES_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/staff-delivery.proto',
    optional: true,
  });
}

/** Every delivery, as the shop sees it. */
@Injectable()
export class StaffDeliveriesGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private deliveries!: StaffDeliveryServiceClient;

  constructor(
    @Inject(STAFF_DELIVERIES_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        SETTING_REASONS.UNAVAILABLE,
        SHIPPER_TRIP_REASONS.CODES_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.deliveries = this.grpcClient.getService(STAFF_DELIVERY_SERVICE_NAME);
  }

  list(
    request: StaffDeliveryListRequest,
  ): Promise<PaginatedGrpcResult<StaffDelivery>> {
    return this.unary((metadata) =>
      this.deliveries.listStaffDeliveries(request, metadata),
    );
  }

  cancel(request: StaffDeliveryCancelRequest): Promise<StaffDelivery> {
    return this.unary(
      (metadata) => this.deliveries.cancelStaffDelivery(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  renewCode(request: StaffDeliveryRequest): Promise<StaffDelivery> {
    return this.unary(
      (metadata) => this.deliveries.renewDeliveryCode(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  takeBack(request: StaffDeliveryReturnRequest): Promise<StaffDelivery> {
    return this.unary(
      (metadata) => this.deliveries.returnDelivery(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }
}
