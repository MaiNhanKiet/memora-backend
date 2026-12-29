import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { ServicePricesGrpcClient } from '../../clients/service-prices-grpc.client';
import { ApiListServicesDocs } from '../docs/services.swagger';
import type { CareServiceDto } from '../dto/services.dto';
import { toCareServiceDto } from '../mappers/services-http.mapper';

@ApiTags('after-sales-services')
@Controller('after-sales/services')
export class ServicesController {
  constructor(private readonly services: ServicePricesGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiListServicesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<CareServiceDto[]> {
    const { items = [] } = await this.services.list({
      actor: toActorFromUserOrGuest(user, guest),
    });
    return items.map(toCareServiceDto);
  }
}
