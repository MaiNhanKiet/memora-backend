import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  DELIVERY_SERVICE_NAME,
  type AssignDeliveryRequest,
  type CreateDeliveryRequest,
  type DeliveryServiceHandler,
  type ListAssignedDeliveriesRequest,
  type ListDeliveriesRequest,
  type RecordDeliveryCustodyRequest,
  type CompleteDeliveryRequest,
  type VerifyDeliveryRecipientRequest,
  type ReportDeliveryFailedRequest,
  type PrepareRedeliveryRequest,
  type GetRedeliveryPaymentContextRequest,
  type DeliveryPickupFallbackRequest,
  type UnscheduleDeliveryRequest,
  type GetOwnDeliveryRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { DeliveryUseCases } from '../application/delivery.use-cases';
import { DeliveryTripUseCases } from '../application/delivery-trip.use-cases';
import { DeliveryHandoverUseCases } from '../application/delivery-handover.use-cases';
import { UnscheduleDeliveryUseCase } from '../application/unschedule-delivery.use-case';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class DeliveryGrpcController implements DeliveryServiceHandler {
  constructor(
    private readonly delivery: DeliveryUseCases,
    private readonly trips: DeliveryTripUseCases,
    private readonly handover: DeliveryHandoverUseCases,
    private readonly unschedule: UnscheduleDeliveryUseCase,
  ) {}

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'VerifyDeliveryRecipient')
  verifyDeliveryRecipient(request: VerifyDeliveryRecipientRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.handover.verify(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'CompleteDelivery')
  completeDelivery(request: CompleteDeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.handover.complete(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'ReportDeliveryFailed')
  reportDeliveryFailed(request: ReportDeliveryFailedRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.handover.fail(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'PrepareRedelivery')
  prepareRedelivery(request: PrepareRedeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.handover.prepareRedelivery(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'GetRedeliveryPaymentContext')
  getRedeliveryPaymentContext(request: GetRedeliveryPaymentContextRequest) {
    return this.handover.getRedeliveryPaymentContext(request);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'CheckDeliveryPickupFallback')
  checkDeliveryPickupFallback(request: DeliveryPickupFallbackRequest) {
    return this.handover.checkPickupFallback(request);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'RecordDeliveryCustody')
  recordDeliveryCustody(request: RecordDeliveryCustodyRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.recordCustody(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'CreateDelivery')
  createDelivery(request: CreateDeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.delivery.create(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'ListDeliveries')
  listDeliveries(request: ListDeliveriesRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.delivery.list(request);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'AssignDelivery')
  assignDelivery(request: AssignDeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.delivery.assign(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'ListAssignedDeliveries')
  listAssignedDeliveries(request: ListAssignedDeliveriesRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.delivery.listAssigned(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'GetOwnDelivery')
  getOwnDelivery(request: GetOwnDeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.trips.getOwnDelivery(request, actor.userId);
  }

  @GrpcMethod(DELIVERY_SERVICE_NAME, 'UnscheduleDelivery')
  unscheduleDelivery(request: UnscheduleDeliveryRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.unschedule.execute(request, actor.userId);
  }
}
