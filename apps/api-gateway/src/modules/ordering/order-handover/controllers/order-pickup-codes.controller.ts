import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import type { AdminOrderDto } from '../../order-management/dto/admin-orders.response.dto';
import { toAdminOrderDto } from '../../order-management/mappers/admin-orders-http.mapper';
import { ApiCheckOrderPickupCodeDocs } from '../docs/order-handover.swagger';
import { CheckOrderPickupCodeBodyDto } from '../dto/order-handover.body.dto';

/** Whose code it is, before anybody opens an order. */
@ApiTags('commerce-admin-orders')
@Controller('admin/orders/pickup-codes')
@RequirePermissions(PERMISSIONS.STORE_HANDOVER)
export class OrderPickupCodesController {
  constructor(private readonly orders: OrdersGrpcClient) {}

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiCheckOrderPickupCodeDocs()
  async check(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { code }: CheckOrderPickupCodeBodyDto,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(
      await this.orders.checkOrderPickupCode({
        actor: toVerifiedActor(user),
        code,
      }),
      false,
    );
  }
}
