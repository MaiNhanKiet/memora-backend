import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_SERVICE_NAME,
  ORDER_STAFF_SERVICE_NAME,
  type OrderDetail,
  type OrderHandoverRequest,
  type OrderPickupCode,
  type OrderPickupCodeCheckRequest,
  type OrderRequest,
  type OrderRingsRefuseRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { HandOverOrderUseCase } from '../application/hand-over-order.use-case';
import { OrderPickupCodeUseCases } from '../application/order-pickup-code.use-cases';
import { RefuseRingsUseCase } from '../application/refuse-rings.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class HandoverGrpcController {
  constructor(
    private readonly handOver: HandOverOrderUseCase,
    private readonly refuse: RefuseRingsUseCase,
    private readonly codes: OrderPickupCodeUseCases,
  ) {}

  @GrpcMethod(ORDER_SERVICE_NAME, 'GetOrderPickupCode')
  getOrderPickupCode(request: OrderRequest): Promise<OrderPickupCode> {
    return this.codes.show(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'RenewOrderPickupCode')
  renewOrderPickupCode(request: OrderRequest): Promise<OrderPickupCode> {
    return this.codes.renew(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'CheckOrderPickupCode')
  checkOrderPickupCode(
    request: OrderPickupCodeCheckRequest,
  ): Promise<OrderDetail> {
    return this.codes.check(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'HandOverOrder')
  handOverOrder(request: OrderHandoverRequest): Promise<OrderDetail> {
    return this.handOver.run(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'RefuseOrderRings')
  refuseOrderRings(request: OrderRingsRefuseRequest): Promise<OrderDetail> {
    return this.refuse.run(request);
  }
}
