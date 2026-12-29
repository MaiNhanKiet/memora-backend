import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  TRIP_PLANNING_SERVICE_NAME,
  type DeliveryTripDetail,
  type TripCancelRequest,
  type TripListRequest,
  type TripListResponse,
  type TripPlanningServiceHandler,
  type TripPlanRequest,
  type TripPlanResponse,
  type TripReassignRequest,
  type TripRequest,
  type TripStopsSetRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DayPlansUseCases } from '../application/day-plans.use-cases';
import { TripsUseCases } from '../application/trips.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class TripPlanningGrpcController implements TripPlanningServiceHandler {
  constructor(
    private readonly trips: TripsUseCases,
    private readonly dayPlans: DayPlansUseCases,
  ) {}

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'ListTrips')
  listTrips(request: TripListRequest): Promise<TripListResponse> {
    return this.trips.list(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'GetTrip')
  getTrip(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.trips.get(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'PlanTrips')
  planTrips(request: TripPlanRequest): Promise<TripPlanResponse> {
    return this.dayPlans.plan(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'SetTripStops')
  setTripStops(request: TripStopsSetRequest): Promise<DeliveryTripDetail> {
    return this.trips.setStops(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'PublishTrip')
  publishTrip(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.trips.publish(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'ReassignTrip')
  reassignTrip(request: TripReassignRequest): Promise<DeliveryTripDetail> {
    return this.trips.reassign(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'CancelTrip')
  cancelTrip(request: TripCancelRequest): Promise<DeliveryTripDetail> {
    return this.trips.cancel(request);
  }

  @GrpcMethod(TRIP_PLANNING_SERVICE_NAME, 'CloseTrip')
  closeTrip(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.trips.close(request);
  }
}
