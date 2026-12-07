import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AllowGuest } from '@app/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { ProductionLockGrpcClient } from '../../clients/production-lock-grpc.client';
import { ApiGetProductionLock } from '../docs/production-lock.swagger';

@ApiTags('production-locks')
@Controller('orders')
export class ProductionLockController {
  constructor(private readonly locks: ProductionLockGrpcClient) {}

  @Get(':orderId/production-lock')
  @AllowGuest({ verified: true })
  @ApiGetProductionLock()
  get(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ) {
    return this.locks
      .get({ orderId, actor: toActorFromUserOrGuest(user, guest) })
      .then((lock) =>
        lock.status === 'NOT_LOCKED'
          ? {
              orderId: lock.orderId,
              status: lock.status,
              finalConfirmationId: lock.finalConfirmationId,
              quoteId: lock.quoteId,
              items: [],
              blockedReason: lock.blockedReason,
              blockedCode: lock.blockedCode,
            }
          : lock,
      );
  }
}
