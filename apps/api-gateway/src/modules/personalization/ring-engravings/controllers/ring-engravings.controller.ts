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
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { RingEngravingGrpcClient } from '../../clients/ring-engraving-grpc.client';
import {
  ApiConfirmRingEngravingsDocs,
  ApiGetRingEngravingsDocs,
  ApiRetakeRingEngravingDocs,
  ApiUseRingEngravingSourceDocs,
} from '../docs/ring-engravings.swagger';
import {
  ConfirmRingEngravingsBodyDto,
  RingEngravingParamsDto,
  UseRingEngravingSourceBodyDto,
} from '../dto/ring-engravings.request.dto';
import type { RingEngravingsDto } from '../dto/ring-engravings.response.dto';
import { toRingEngravingsDto } from '../mappers/ring-engravings-http.mapper';

/** What the customer does for the engravings after the deposit. */
@ApiTags('ring-engravings')
@Controller('orders/:orderId/items/:ringItemId/engravings')
export class RingEngravingsController {
  constructor(private readonly engravings: RingEngravingGrpcClient) {}

  @Get()
  @ApiAllowGuest({ verified: true })
  @Header('Cache-Control', 'private, no-store')
  @ApiGetRingEngravingsDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
  ): Promise<RingEngravingsDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toRingEngravingsDto(
      await this.engravings.get({ actor, orderId, ringItemId }),
    );
  }

  @Post('confirm')
  @RequirePermissions(PERMISSIONS.ORDER_CREATE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiConfirmRingEngravingsDocs()
  async confirm(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() { engravingToken }: ConfirmRingEngravingsBodyDto,
  ): Promise<RingEngravingsDto> {
    const actor = toVerifiedActor(user);
    return toRingEngravingsDto(
      await this.engravings.confirm({
        actor,
        orderId,
        ringItemId,
        engravingToken,
      }),
    );
  }

  @Put(':zoneCode/source')
  @RequirePermissions(PERMISSIONS.ORDER_CREATE)
  @Header('Cache-Control', 'private, no-store')
  @ApiUseRingEngravingSourceDocs()
  async useSource(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { orderId, ringItemId, zoneCode }: RingEngravingParamsDto,
    @Body() { sourceId }: UseRingEngravingSourceBodyDto,
  ): Promise<RingEngravingsDto> {
    const actor = toVerifiedActor(user);
    return toRingEngravingsDto(
      await this.engravings.useSource({
        actor,
        orderId,
        ringItemId,
        zoneCode,
        sourceId,
      }),
    );
  }

  @Post(':zoneCode/retake')
  @RequirePermissions(PERMISSIONS.ORDER_CREATE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiRetakeRingEngravingDocs()
  async retake(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { orderId, ringItemId, zoneCode }: RingEngravingParamsDto,
  ): Promise<RingEngravingsDto> {
    const actor = toVerifiedActor(user);
    return toRingEngravingsDto(
      await this.engravings.retake({ actor, orderId, ringItemId, zoneCode }),
    );
  }
}
