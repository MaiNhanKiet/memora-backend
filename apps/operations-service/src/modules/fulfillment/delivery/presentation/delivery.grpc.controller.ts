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
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { DeliveryUseCases } from '../application/delivery.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class DeliveryGrpcController implements DeliveryServiceHandler {
  constructor(private readonly delivery: DeliveryUseCases) {}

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
}
