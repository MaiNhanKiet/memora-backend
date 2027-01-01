import {
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { ApiEnableRingMemoryDocs } from '../docs/checkout-orders.swagger';
import type { OrderRingDto } from '../dto/orders.response.dto';
import { toOrderRingDto } from '../mappers/orders-http.mapper';

/** Apart from the other orders, which a guest has too: a memory is opened with an account. */
@ApiTags('commerce-orders')
@Controller('orders/:orderId/items/:ringItemId/memory')
export class OrderMemoriesController {
  constructor(private readonly orders: OrdersGrpcClient) {}

  @Post()
  @RequirePermissions(PERMISSIONS.ORDER_CREATE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiEnableRingMemoryDocs()
  async enable(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
  ): Promise<OrderRingDto> {
    const actor = toVerifiedActor(user);
    return toOrderRingDto(
      await this.orders.enableRingMemory({ actor, orderId, ringItemId }),
    );
  }
}
