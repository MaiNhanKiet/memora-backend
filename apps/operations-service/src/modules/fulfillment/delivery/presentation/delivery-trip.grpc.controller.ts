import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  DELIVERY_TRIP_SERVICE_NAME,
  type ActOnOwnDeliveryTripRequest,
  type ActOnManagedDeliveryTripRequest,
  type GetDeliveryDispatchManifestRequest,
  type GetOwnDeliveryDashboardRequest,
  type ListDeliveryTripsRequest,
  type ListOwnDeliveryHistoryRequest,
  type PreviewIncidentResolutionRequest,
  type DeliveryTripRevisionRequest,
  type ReassignDeliveryTripShipperRequest,
  type SetDraftDeliveryTripRequest,
  type SetDeliveryTripManifestRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { DeliveryTripUseCases } from '../application/delivery-trip.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class DeliveryTripGrpcController {
  constructor(private readonly trips: DeliveryTripUseCases) {}

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'GetDeliveryDispatchManifest')
  getDispatchManifest(request: GetDeliveryDispatchManifestRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.getDispatchManifest(request);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ActOnManagedDeliveryTrip')
  actOnManagedDeliveryTrip(request: ActOnManagedDeliveryTripRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.actAsManager(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'PreviewIncidentResolution')
  previewIncidentResolution(request: PreviewIncidentResolutionRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.previewIncidentResolution(request);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ActOnOwnDeliveryTrip')
  actOnOwnDeliveryTrip(request: ActOnOwnDeliveryTripRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.actAsShipper(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'PublishDeliveryTrip')
  publish(request: DeliveryTripRevisionRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.publish(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'CloseDeliveryTrip')
  close(request: DeliveryTripRevisionRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.close(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'CancelDeliveryTrip')
  cancel(request: DeliveryTripRevisionRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.cancel(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ReassignDeliveryTripShipper')
  reassignShipper(request: ReassignDeliveryTripShipperRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.reassignShipper(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ListDeliveryTrips')
  list(request: ListDeliveryTripsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.list(request);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ListOwnDeliveryTrips')
  listOwn(request: ListDeliveryTripsRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.list(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'GetOwnDeliveryDashboard')
  getOwnDashboard(request: GetOwnDeliveryDashboardRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.getOwnDashboard(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'ListOwnDeliveryHistory')
  listOwnHistory(request: ListOwnDeliveryHistoryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.listOwnHistory(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'SetDraftDeliveryTrip')
  setDraft(request: SetDraftDeliveryTripRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.setDraft(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_TRIP_SERVICE_NAME, 'SetDeliveryTripManifest')
  setManifest(request: SetDeliveryTripManifestRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.setManifest(request, actor.userId);
  }
}
