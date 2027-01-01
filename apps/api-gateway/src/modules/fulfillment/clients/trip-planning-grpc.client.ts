import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DELIVERY_REASONS,
  FULFILLMENT_PACKAGE,
  SETTING_REASONS,
  TRIP_PLANNING_SERVICE_NAME,
  WORK_ORDER_REASONS,
  type DeliveryTripDetail,
  type TripCancelRequest,
  type TripListRequest,
  type TripListResponse,
  type TripPlanningServiceClient,
  type TripPlanRequest,
  type TripPlanResponse,
  type TripReassignRequest,
  type TripRequest,
  type TripStopsSetRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const TRIP_PLANNING_GRPC_CLIENT = 'TRIP_PLANNING_GRPC_CLIENT';

/** A change asks settings, IAM and OSRM, and waits for others who plan at the same time. */
const PLANNING_TIMEOUT_MS = 15_000;

export function tripPlanningGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: TRIP_PLANNING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/trip-planning.proto',
    optional: true,
  });
}

/** The trips of a delivery day, as the Manager plans them. */
@Injectable()
export class TripPlanningGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private trips!: TripPlanningServiceClient;

  constructor(
    @Inject(TRIP_PLANNING_GRPC_CLIENT)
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
    this.trips = this.grpcClient.getService(TRIP_PLANNING_SERVICE_NAME);
  }

  list(request: TripListRequest): Promise<TripListResponse> {
    return this.unary((metadata) => this.trips.listTrips(request, metadata));
  }

  get(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.unary((metadata) => this.trips.getTrip(request, metadata));
  }

  plan(request: TripPlanRequest): Promise<TripPlanResponse> {
    return this.unary(
      (metadata) => this.trips.planTrips(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  setStops(request: TripStopsSetRequest): Promise<DeliveryTripDetail> {
    return this.unary(
      (metadata) => this.trips.setTripStops(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  publish(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.unary(
      (metadata) => this.trips.publishTrip(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  reassign(request: TripReassignRequest): Promise<DeliveryTripDetail> {
    return this.unary(
      (metadata) => this.trips.reassignTrip(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  cancel(request: TripCancelRequest): Promise<DeliveryTripDetail> {
    return this.unary(
      (metadata) => this.trips.cancelTrip(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  close(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.unary(
      (metadata) => this.trips.closeTrip(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }
}
