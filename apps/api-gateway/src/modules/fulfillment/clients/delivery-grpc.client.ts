import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DELIVERY_SERVICE_NAME,
  DELIVERY_TRIP_SERVICE_NAME,
  OPERATIONAL_SETTING_SERVICE_NAME,
  UNBOOKED_DELIVERY_SERVICE_NAME,
  type ListUnbookedOverdueDeliveriesRequest,
  type RecordUnbookedOverdueNoteRequest,
  type UnbookedDeliveryServiceClient,
  type UnscheduleDeliveryRequest,
  type ListOperationalSettingsRequest,
  type OperationalSettingServiceClient,
  type UpdateOperationalSettingRequest,
  type AssignDeliveryRequest,
  type CreateDeliveryRequest,
  type DeliveryServiceClient,
  type DeliveryTripServiceClient,
  type ListDeliveriesRequest,
  type ListDeliveryTripsRequest,
  type GetOwnDeliveryDashboardRequest,
  type GetOwnDeliveryRequest,
  type GetDeliveryDispatchManifestRequest,
  type ActOnOwnDeliveryTripRequest,
  type ActOnManagedDeliveryTripRequest,
  type PreviewIncidentResolutionRequest,
  type RecordDeliveryCustodyRequest,
  type CompleteDeliveryRequest,
  type VerifyDeliveryRecipientRequest,
  type ReportDeliveryFailedRequest,
  type PrepareRedeliveryRequest,
  type DeliveryTripRevisionRequest,
  type SetDraftDeliveryTripRequest,
  type SetDeliveryTripManifestRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';
import { PICKUP_HANDOVER_GRPC_CLIENT } from './pickup-handover-grpc.client';

@Injectable()
export class DeliveryGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: DeliveryServiceClient;
  private trips!: DeliveryTripServiceClient;
  private settings!: OperationalSettingServiceClient;
  private unbooked!: UnbookedDeliveryServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PICKUP_HANDOVER_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<DeliveryServiceClient>(
      DELIVERY_SERVICE_NAME,
    );
    this.trips = this.client.getService<DeliveryTripServiceClient>(
      DELIVERY_TRIP_SERVICE_NAME,
    );
    this.settings = this.client.getService<OperationalSettingServiceClient>(
      OPERATIONAL_SETTING_SERVICE_NAME,
    );
    this.unbooked = this.client.getService<UnbookedDeliveryServiceClient>(
      UNBOOKED_DELIVERY_SERVICE_NAME,
    );
  }

  create(request: CreateDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.createDelivery(request, metadata),
    );
  }

  list(request: ListDeliveriesRequest) {
    return this.unary((metadata) =>
      this.service.listDeliveries(request, metadata),
    );
  }

  assign(request: AssignDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.assignDelivery(request, metadata),
    );
  }

  getDispatchManifest(request: GetDeliveryDispatchManifestRequest) {
    return this.unary((metadata) =>
      this.trips.getDeliveryDispatchManifest(request, metadata),
    );
  }

  listTrips(request: ListDeliveryTripsRequest) {
    return this.unary((metadata) =>
      this.trips.listDeliveryTrips(request, metadata),
    );
  }

  getOwnDashboard(request: GetOwnDeliveryDashboardRequest) {
    return this.unary((metadata) =>
      this.trips.getOwnDeliveryDashboard(request, metadata),
    );
  }

  getOwnDelivery(request: GetOwnDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.getOwnDelivery(request, metadata),
    );
  }

  setDraftTrip(request: SetDraftDeliveryTripRequest) {
    return this.unary((metadata) =>
      this.trips.setDraftDeliveryTrip(request, metadata),
    );
  }

  setTripManifest(request: SetDeliveryTripManifestRequest) {
    return this.unary((metadata) =>
      this.trips.setDeliveryTripManifest(request, metadata),
    );
  }

  previewIncidentResolution(request: PreviewIncidentResolutionRequest) {
    return this.unary((metadata) =>
      this.trips.previewIncidentResolution(request, metadata),
    );
  }

  actOnManagedTrip(request: ActOnManagedDeliveryTripRequest) {
    return this.unary((metadata) =>
      this.trips.actOnManagedDeliveryTrip(request, metadata),
    );
  }

  publishTrip(request: DeliveryTripRevisionRequest) {
    return this.unary((metadata) =>
      this.trips.publishDeliveryTrip(request, metadata),
    );
  }

  closeTrip(request: DeliveryTripRevisionRequest) {
    return this.unary((metadata) =>
      this.trips.closeDeliveryTrip(request, metadata),
    );
  }

  cancelTrip(request: DeliveryTripRevisionRequest) {
    return this.unary((metadata) =>
      this.trips.cancelDeliveryTrip(request, metadata),
    );
  }

  recordCustody(request: RecordDeliveryCustodyRequest) {
    return this.unary((metadata) =>
      this.service.recordDeliveryCustody(request, metadata),
    );
  }

  verifyRecipient(request: VerifyDeliveryRecipientRequest) {
    return this.unary((metadata) =>
      this.service.verifyDeliveryRecipient(request, metadata),
    );
  }

  complete(request: CompleteDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.completeDelivery(request, metadata),
    );
  }

  reportFailed(request: ReportDeliveryFailedRequest) {
    return this.unary((metadata) =>
      this.service.reportDeliveryFailed(request, metadata),
    );
  }

  prepareRedelivery(request: PrepareRedeliveryRequest) {
    return this.unary((metadata) =>
      this.service.prepareRedelivery(request, metadata),
    );
  }

  actOnOwnTrip(request: ActOnOwnDeliveryTripRequest) {
    return this.unary((metadata) =>
      this.trips.actOnOwnDeliveryTrip(request, metadata),
    );
  }

  listOperationalSettings(request: ListOperationalSettingsRequest) {
    return this.unary((metadata) =>
      this.settings.listOperationalSettings(request, metadata),
    );
  }

  updateOperationalSetting(request: UpdateOperationalSettingRequest) {
    return this.unary((metadata) =>
      this.settings.updateOperationalSetting(request, metadata),
    );
  }

  unscheduleDelivery(request: UnscheduleDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.unscheduleDelivery(request, metadata),
    );
  }

  listUnbookedOverdue(request: ListUnbookedOverdueDeliveriesRequest) {
    return this.unary((metadata) =>
      this.unbooked.listUnbookedOverdueDeliveries(request, metadata),
    );
  }

  recordUnbookedOverdueNote(request: RecordUnbookedOverdueNoteRequest) {
    return this.unary((metadata) =>
      this.unbooked.recordUnbookedOverdueNote(request, metadata),
    );
  }
}
