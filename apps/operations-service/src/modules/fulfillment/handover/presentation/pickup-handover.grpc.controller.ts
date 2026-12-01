import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerActor,
  requireUserActor,
} from '@app/common';
import {
  PICKUP_HANDOVER_SERVICE_NAME,
  type CompletePickupHandoverRequest,
  type CreatePickupHandoverSessionRequest,
  type GetPickupHandoverSessionRequest,
  type GetPickupHandoverStatusRequest,
  type PickupHandoverServiceHandler,
  type VerifyPickupRecipientRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { PickupHandoverUseCases } from '../application/pickup-handover.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class PickupHandoverGrpcController implements PickupHandoverServiceHandler {
  constructor(private readonly useCases: PickupHandoverUseCases) {}

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'CreatePickupHandoverSession')
  createPickupHandoverSession(request: CreatePickupHandoverSessionRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.create(request.orderId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupHandoverSession')
  getPickupHandoverSession(request: GetPickupHandoverSessionRequest) {
    const owner = requireCustomerActor(parseVerifiedActor(request.actor));
    return this.useCases.get(request.sessionId, owner.customerIdentityId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'VerifyPickupRecipient')
  verifyPickupRecipient(request: VerifyPickupRecipientRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.verify(
      request.sessionId,
      request.qrToken,
      staff.userId,
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'CompletePickupHandover')
  completePickupHandover(request: CompletePickupHandoverRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.complete(
      request.sessionId,
      request.ringItemIds,
      staff.userId,
      request.notes,
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupHandoverStatus')
  getPickupHandoverStatus(request: GetPickupHandoverStatusRequest) {
    const owner = requireCustomerActor(parseVerifiedActor(request.actor));
    return this.useCases.getStatus(request.orderId, owner.customerIdentityId);
  }
}
