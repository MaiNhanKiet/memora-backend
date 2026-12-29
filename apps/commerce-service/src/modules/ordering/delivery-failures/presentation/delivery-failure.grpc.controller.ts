import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_STAFF_SERVICE_NAME,
  type DeliveryFailureResolveRequest,
  type OrderDetail,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ResolveDeliveryFailureUseCase } from '../application/resolve-delivery-failure.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DeliveryFailureGrpcController {
  constructor(private readonly resolve: ResolveDeliveryFailureUseCase) {}

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'ResolveDeliveryFailure')
  resolveDeliveryFailure(
    request: DeliveryFailureResolveRequest,
  ): Promise<OrderDetail> {
    return this.resolve.run(request);
  }
}
