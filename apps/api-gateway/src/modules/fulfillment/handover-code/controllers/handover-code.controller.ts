import { Controller, Get, Header, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { OrderBuyers } from '../../../ordering/shared/order-buyers';
import { HandoverCodeGrpcClient } from '../../clients/handover-code-grpc.client';
import { ApiGetHandoverCodeDocs } from '../docs/handover-code.swagger';
import type { HandoverCodeDto } from '../dto/handover-code.response.dto';

@ApiTags('fulfillment-delivery-booking')
@ApiAllowGuest({ verified: true })
@Controller('orders/:orderId/handover')
export class HandoverCodeController {
  constructor(
    private readonly codes: HandoverCodeGrpcClient,
    private readonly buyers: OrderBuyers,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiGetHandoverCodeDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<HandoverCodeDto> {
    const actor = await this.buyers.require(user, guest);
    const { code, isLocked } = await this.codes.get({ actor, orderId });
    return { code: code ?? null, isLocked: isLocked ?? false };
  }
}
