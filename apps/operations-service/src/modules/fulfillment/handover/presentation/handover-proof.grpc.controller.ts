import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  FULFILLMENT_SERVICE_NAME,
  type FulfillmentServiceHandler,
  type GetCancellationProductionSnapshotRequest,
  type StopOrderForCancellationRequest,
  type GetFullOrderHandoverForRingItemRequest,
  type GetFullOrderHandoverForRingItemResponse,
  type ListOrderOperationsEventsRequest,
} from '@app/contracts';
import { ListOrderOperationsEventsUseCase } from '../application/order-operations-events';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { StopOrderForCancellationUseCase } from '../application/stop-order-for-cancellation.use-case';
import { GetFullOrderHandoverUseCase } from '../application/get-full-order-handover.use-case';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class HandoverProofGrpcController implements FulfillmentServiceHandler {
  constructor(
    private readonly getFullOrderHandoverUseCase: GetFullOrderHandoverUseCase,
    private readonly cancellation: StopOrderForCancellationUseCase,
    private readonly orderEvents: ListOrderOperationsEventsUseCase,
  ) {}

  @GrpcMethod(FULFILLMENT_SERVICE_NAME, 'ListOrderOperationsEvents')
  listOrderOperationsEvents(request: ListOrderOperationsEventsRequest) {
    return this.orderEvents.execute(request);
  }

  @GrpcMethod(FULFILLMENT_SERVICE_NAME, 'GetCancellationProductionSnapshot')
  getCancellationProductionSnapshot(
    request: GetCancellationProductionSnapshotRequest,
  ) {
    return this.cancellation.snapshot(
      request.orderId,
      request.allowPreLock === true,
    );
  }

  @GrpcMethod(FULFILLMENT_SERVICE_NAME, 'StopOrderForCancellation')
  stopOrderForCancellation(request: StopOrderForCancellationRequest) {
    return this.cancellation.stop(request);
  }

  @GrpcMethod(FULFILLMENT_SERVICE_NAME, 'GetFullOrderHandoverForRingItem')
  getFullOrderHandoverForRingItem(
    request: GetFullOrderHandoverForRingItemRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse> {
    return this.getFullOrderHandoverUseCase.execute(request);
  }
}
