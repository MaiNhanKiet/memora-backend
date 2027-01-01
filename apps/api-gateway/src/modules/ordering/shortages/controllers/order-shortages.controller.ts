import {
  Body,
  Controller,
  Get,
  Header,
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
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import type { OrderDto } from '../../checkout-orders/dto/orders.response.dto';
import { toOrderDto } from '../../checkout-orders/mappers/orders-http.mapper';
import { ShortagesGrpcClient } from '../../clients/shortages-grpc.client';
import { OrderBuyers } from '../../shared/order-buyers';
import {
  ApiChooseForShortageDocs,
  ApiListSubstitutesDocs,
} from '../docs/shortages.swagger';
import { ChooseForShortageBodyDto } from '../dto/shortages.request.dto';
import type { SubstituteStoneDto } from '../dto/shortages.response.dto';
import { toSubstituteStoneDto } from '../mappers/shortages-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders/:orderId/shortages/:shortageId')
@ApiAllowGuest({ verified: true })
export class OrderShortagesController {
  constructor(
    private readonly shortages: ShortagesGrpcClient,
    private readonly buyers: OrderBuyers,
  ) {}

  @Get('substitutes')
  @Header('Cache-Control', 'private, no-store')
  @ApiListSubstitutesDocs()
  async substitutes(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('shortageId', ParseUUIDPipe) shortageId: string,
  ): Promise<SubstituteStoneDto[]> {
    const { items = [] } = await this.shortages.listSubstitutes({
      actor: toActorFromUserOrGuest(user, guest),
      orderId,
      shortageId,
    });
    return items.map(toSubstituteStoneDto);
  }

  @Post('choice')
  @HttpCode(HttpStatus.OK)
  @ApiChooseForShortageDocs()
  async choose(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('shortageId', ParseUUIDPipe) shortageId: string,
    @Body() body: ChooseForShortageBodyDto,
  ): Promise<OrderDto> {
    return toOrderDto(
      await this.shortages.chooseForShortage({
        actor: await this.buyers.require(user, guest),
        orderId,
        shortageId,
        choice: body.choice,
        gemstoneId: body.gemstoneId ?? undefined,
        expectedPriceVnd: body.expectedPriceVnd?.toString(),
      }),
    );
  }
}
