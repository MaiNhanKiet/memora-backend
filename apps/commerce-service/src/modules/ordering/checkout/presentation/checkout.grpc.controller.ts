import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_SERVICE_NAME,
  type OrderPlaceRequest,
  type OrderPreview,
  type OrderPreviewRequest,
  type PlacedOrder,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CheckoutUseCases } from '../application/checkout.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class CheckoutGrpcController {
  constructor(private readonly checkout: CheckoutUseCases) {}

  @GrpcMethod(ORDER_SERVICE_NAME, 'PreviewOrder')
  previewOrder(request: OrderPreviewRequest): Promise<OrderPreview> {
    return this.checkout.preview(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'PlaceOrder')
  placeOrder(request: OrderPlaceRequest): Promise<PlacedOrder> {
    return this.checkout.place(request);
  }
}
