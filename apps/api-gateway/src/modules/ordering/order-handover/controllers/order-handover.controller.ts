import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import type { AdminOrderDto } from '../../order-management/dto/admin-orders.response.dto';
import { toAdminOrderDto } from '../../order-management/mappers/admin-orders-http.mapper';
import {
  OpenDepositBodyDto,
  type DepositDto,
} from '../../payments/dto/order-payment.dto';
import { toDepositDto } from '../../payments/mappers/order-payment-http.mapper';
import { assertPaymentRedirectUrlsAllowed } from '../../payments/payment-redirect-url';
import {
  ApiHandOverOrderDocs,
  ApiOpenBalanceDocs,
  ApiRefuseOrderRingsDocs,
} from '../docs/order-handover.swagger';
import {
  HandOverOrderBodyDto,
  RefuseOrderRingsBodyDto,
} from '../dto/order-handover.body.dto';

/** A customer in the store pays what is left and gets the rings, or does not take them. */
@ApiTags('commerce-admin-orders')
@Controller('admin/orders/:orderId')
@RequirePermissions(PERMISSIONS.STORE_HANDOVER)
export class OrderHandoverController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly config: ConfigService,
  ) {}

  @Post('payments')
  @Header('Cache-Control', 'private, no-store')
  @ApiOpenBalanceDocs()
  async openBalance(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { returnUrl, cancelUrl }: OpenDepositBodyDto,
  ): Promise<DepositDto> {
    assertPaymentRedirectUrlsAllowed(
      { returnUrl, cancelUrl },
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    return toDepositDto(
      await this.orders.openBalance({
        actor: toVerifiedActor(user),
        orderId,
        returnUrl,
        cancelUrl,
      }),
    );
  }

  @Post('handover')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiHandOverOrderDocs()
  async handOver(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: HandOverOrderBodyDto,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(
      await this.orders.handOverOrder({
        actor: toVerifiedActor(user),
        orderId,
        recipientName: body.recipientName,
        recipientChecked: body.recipientChecked,
        ringsChecked: body.ringsChecked,
        note: body.note ?? undefined,
        pickupCode: body.pickupCode ?? undefined,
      }),
      false,
    );
  }

  @Post('handover/refuse')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiRefuseOrderRingsDocs()
  async refuse(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { reason, ringItemIds }: RefuseOrderRingsBodyDto,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(
      await this.orders.refuseOrderRings({
        actor: toVerifiedActor(user),
        orderId,
        reason,
        ringItemIds,
      }),
      true,
    );
  }
}
