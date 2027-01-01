import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { OrderBuyers } from '../../../ordering/shared/order-buyers';
import { DeliveryBookingGrpcClient } from '../../clients/delivery-booking-grpc.client';
import {
  ApiChooseDeliveryDayDocs,
  ApiListDeliverySlotsDocs,
} from '../docs/delivery-booking.swagger';
import { ChooseDeliveryDayBodyDto } from '../dto/delivery-booking.request.dto';
import type {
  DeliveryAppointmentDto,
  DeliverySlotsDto,
} from '../dto/delivery-booking.response.dto';
import {
  toDeliveryAppointmentDto,
  toDeliverySlotsDto,
} from '../mappers/delivery-booking-http.mapper';

@ApiTags('fulfillment-delivery-booking')
@ApiAllowGuest({ verified: true })
@Controller('orders/:orderId')
export class DeliveryBookingController {
  constructor(
    private readonly bookings: DeliveryBookingGrpcClient,
    private readonly buyers: OrderBuyers,
  ) {}

  @Get('delivery-slots')
  @Header('Cache-Control', 'private, no-store')
  @ApiListDeliverySlotsDocs()
  async slots(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<DeliverySlotsDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toDeliverySlotsDto(
      await this.bookings.listSlots({ actor, orderId }),
    );
  }

  @Put('delivery-appointment')
  @ApiChooseDeliveryDayDocs()
  async choose(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { deliveryDate, shift }: ChooseDeliveryDayBodyDto,
  ): Promise<DeliveryAppointmentDto> {
    const actor = await this.buyers.require(user, guest);
    return toDeliveryAppointmentDto(
      await this.bookings.chooseDay({ actor, orderId, deliveryDate, shift }),
    );
  }
}
