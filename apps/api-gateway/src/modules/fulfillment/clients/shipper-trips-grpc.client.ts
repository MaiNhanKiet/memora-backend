import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  FULFILLMENT_PACKAGE,
  SETTING_REASONS,
  SHIPPER_TRIP_REASONS,
  SHIPPER_TRIP_SERVICE_NAME,
  type ArrivalSoonRequest,
  type DeliveryCompleteRequest,
  type DeliveryFailRequest,
  type ParcelIssueRequest,
  type ShipperTripDetail,
  type ShipperTripListRequest,
  type ShipperTripListResponse,
  type ShipperTripRequest,
  type ShipperTripServiceClient,
  type ShipperTripStartRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const SHIPPER_TRIPS_GRPC_CLIENT = 'SHIPPER_TRIPS_GRPC_CLIENT';

/** A change waits for others who plan trips at the same time. */
const PLANNING_TIMEOUT_MS = 15_000;

export function shipperTripsGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: SHIPPER_TRIPS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/shipper-trip.proto',
    optional: true,
  });
}

/** The own trips of a shipper. */
@Injectable()
export class ShipperTripsGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private trips!: ShipperTripServiceClient;

  constructor(
    @Inject(SHIPPER_TRIPS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
        SHIPPER_TRIP_REASONS.CODES_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.trips = this.grpcClient.getService(SHIPPER_TRIP_SERVICE_NAME);
  }

  list(request: ShipperTripListRequest): Promise<ShipperTripListResponse> {
    return this.unary((metadata) =>
      this.trips.listShipperTrips(request, metadata),
    );
  }

  get(request: ShipperTripRequest): Promise<ShipperTripDetail> {
    return this.unary((metadata) =>
      this.trips.getShipperTrip(request, metadata),
    );
  }

  start(request: ShipperTripStartRequest): Promise<ShipperTripDetail> {
    return this.unary(
      (metadata) => this.trips.startTrip(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  reportParcelIssue(request: ParcelIssueRequest): Promise<ShipperTripDetail> {
    return this.unary(
      (metadata) => this.trips.reportParcelIssue(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  announceArrival(request: ArrivalSoonRequest): Promise<ShipperTripDetail> {
    return this.unary(
      (metadata) => this.trips.announceArrival(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  complete(request: DeliveryCompleteRequest): Promise<ShipperTripDetail> {
    return this.unary(
      (metadata) => this.trips.completeDelivery(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  fail(request: DeliveryFailRequest): Promise<ShipperTripDetail> {
    return this.unary(
      (metadata) => this.trips.failDelivery(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }
}
