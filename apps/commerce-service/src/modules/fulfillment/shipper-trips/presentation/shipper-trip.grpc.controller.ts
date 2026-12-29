import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  SHIPPER_TRIP_SERVICE_NAME,
  type ArrivalSoonRequest,
  type DeliveryCompleteRequest,
  type DeliveryFailRequest,
  type ParcelIssueRequest,
  type ShipperTripDetail,
  type ShipperTripListRequest,
  type ShipperTripListResponse,
  type ShipperTripRequest,
  type ShipperTripServiceHandler,
  type ShipperTripStartRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DeliveryResultsUseCases } from '../application/delivery-results.use-cases';
import { OwnTripsUseCases } from '../application/own-trips.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ShipperTripGrpcController implements ShipperTripServiceHandler {
  constructor(
    private readonly trips: OwnTripsUseCases,
    private readonly results: DeliveryResultsUseCases,
  ) {}

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'ListShipperTrips')
  listShipperTrips(
    request: ShipperTripListRequest,
  ): Promise<ShipperTripListResponse> {
    return this.trips.list(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'GetShipperTrip')
  getShipperTrip(request: ShipperTripRequest): Promise<ShipperTripDetail> {
    return this.trips.get(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'StartTrip')
  startTrip(request: ShipperTripStartRequest): Promise<ShipperTripDetail> {
    return this.trips.start(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'ReportParcelIssue')
  reportParcelIssue(request: ParcelIssueRequest): Promise<ShipperTripDetail> {
    return this.trips.reportIssue(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'AnnounceArrival')
  announceArrival(request: ArrivalSoonRequest): Promise<ShipperTripDetail> {
    return this.trips.announce(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'CompleteDelivery')
  completeDelivery(
    request: DeliveryCompleteRequest,
  ): Promise<ShipperTripDetail> {
    return this.results.complete(request);
  }

  @GrpcMethod(SHIPPER_TRIP_SERVICE_NAME, 'FailDelivery')
  failDelivery(request: DeliveryFailRequest): Promise<ShipperTripDetail> {
    return this.results.fail(request);
  }
}
