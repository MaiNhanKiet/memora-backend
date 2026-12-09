import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  UNBOOKED_DELIVERY_SERVICE_NAME,
  type ListUnbookedOverdueDeliveriesRequest,
  type RecordUnbookedOverdueNoteRequest,
  type UnbookedDeliveryServiceHandler,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { UnbookedDeliveryUseCases } from '../application/unbooked-delivery.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class UnbookedDeliveryGrpcController implements UnbookedDeliveryServiceHandler {
  constructor(private readonly deliveries: UnbookedDeliveryUseCases) {}

  @GrpcMethod(UNBOOKED_DELIVERY_SERVICE_NAME, 'ListUnbookedOverdueDeliveries')
  listUnbookedOverdueDeliveries(request: ListUnbookedOverdueDeliveriesRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveries.list(request);
  }

  @GrpcMethod(UNBOOKED_DELIVERY_SERVICE_NAME, 'RecordUnbookedOverdueNote')
  recordUnbookedOverdueNote(request: RecordUnbookedOverdueNoteRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveries.recordNote(request, actor.userId);
  }
}
