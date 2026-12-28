import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_CANCELLATION_SERVICE_NAME,
  type OrderDetail,
  type OrderStaffCancelRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CancelOrderUseCase } from '../application/cancel-order.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class CancellationGrpcController {
  constructor(private readonly cancelOrder: CancelOrderUseCase) {}

  @GrpcMethod(ORDER_CANCELLATION_SERVICE_NAME, 'CancelOrderByStaff')
  cancelOrderByStaff(request: OrderStaffCancelRequest): Promise<OrderDetail> {
    return this.cancelOrder.run(request);
  }
}
