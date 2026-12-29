import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import type { DeliveryRequestDto } from '../../../ordering/checkout-orders/dto/orders.response.dto';
import {
  toDeliveryRequestDto,
  toOrderAddress,
} from '../../../ordering/checkout-orders/mappers/orders-http.mapper';
import { OrderBuyers } from '../../../ordering/shared/order-buyers';
import { DeliveryRequestsGrpcClient } from '../../clients/delivery-requests-grpc.client';
import {
  ApiCancelDeliveryRequestDocs,
  ApiCreateDeliveryRequestDocs,
  ApiRespondDeliveryProposalDocs,
} from '../docs/delivery-requests.swagger';
import {
  CreateDeliveryRequestBodyDto,
  OwnDeliveryRequestParamDto,
  RespondDeliveryProposalBodyDto,
} from '../dto/delivery-requests.request.dto';

@ApiTags('fulfillment-delivery-requests')
@ApiAllowGuest({ verified: true })
@Controller('orders/:orderId/delivery-requests')
export class OwnDeliveryRequestsController {
  constructor(
    private readonly requests: DeliveryRequestsGrpcClient,
    private readonly buyers: OrderBuyers,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiCreateDeliveryRequestDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CreateDeliveryRequestBodyDto,
  ): Promise<DeliveryRequestDto> {
    const actor = await this.buyers.require(user, guest);
    return toDeliveryRequestDto(
      await this.requests.create({
        actor,
        orderId,
        requestType: body.requestType,
        customerNote: body.customerNote ?? undefined,
        deliveryAddress: body.deliveryAddress
          ? toOrderAddress(body.deliveryAddress)
          : undefined,
      }),
    );
  }

  @Post(':requestId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelDeliveryRequestDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { orderId, requestId }: OwnDeliveryRequestParamDto,
  ): Promise<DeliveryRequestDto> {
    const actor = await this.buyers.require(user, guest);
    return toDeliveryRequestDto(
      await this.requests.cancel({ actor, orderId, requestId }),
    );
  }

  @Post(':requestId/respond')
  @HttpCode(HttpStatus.OK)
  @ApiRespondDeliveryProposalDocs()
  async respond(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { orderId, requestId }: OwnDeliveryRequestParamDto,
    @Body() { accept }: RespondDeliveryProposalBodyDto,
  ): Promise<DeliveryRequestDto> {
    const actor = await this.buyers.require(user, guest);
    return toDeliveryRequestDto(
      await this.requests.respond({ actor, orderId, requestId, accept }),
    );
  }
}
