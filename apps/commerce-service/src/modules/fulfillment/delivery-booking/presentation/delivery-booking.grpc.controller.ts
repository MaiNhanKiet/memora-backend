import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DELIVERY_BOOKING_SERVICE_NAME,
  type DeliveryBookingServiceHandler,
  type DeliveryDayChooseRequest,
  type DeliverySlotListRequest,
  type DeliverySlotListResponse,
  type OrderDelivery,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DeliveryBookingUseCases } from '../application/delivery-booking.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DeliveryBookingGrpcController implements DeliveryBookingServiceHandler {
  constructor(private readonly bookings: DeliveryBookingUseCases) {}

  @GrpcMethod(DELIVERY_BOOKING_SERVICE_NAME, 'ListDeliverySlots')
  listDeliverySlots(
    request: DeliverySlotListRequest,
  ): Promise<DeliverySlotListResponse> {
    return this.bookings.slots(request);
  }

  @GrpcMethod(DELIVERY_BOOKING_SERVICE_NAME, 'ChooseDeliveryDay')
  chooseDeliveryDay(request: DeliveryDayChooseRequest): Promise<OrderDelivery> {
    return this.bookings.choose(request);
  }
}
