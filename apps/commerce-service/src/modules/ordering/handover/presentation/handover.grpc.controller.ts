import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_STAFF_SERVICE_NAME,
  type OrderDetail,
  type OrderHandoverRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { HandOverOrderUseCase } from '../application/hand-over-order.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class HandoverGrpcController {
  constructor(private readonly handOver: HandOverOrderUseCase) {}

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'HandOverOrder')
  handOverOrder(request: OrderHandoverRequest): Promise<OrderDetail> {
    return this.handOver.run(request);
  }
}
