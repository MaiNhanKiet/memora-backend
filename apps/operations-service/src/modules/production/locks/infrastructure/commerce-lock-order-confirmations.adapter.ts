import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import type {
  GetProductionLockRequest,
  CommerceOrderingServiceClient,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import type { LockOrderConfirmations } from '../application/lock-order-confirmations.port';

@Injectable()
export class CommerceLockOrderConfirmations implements LockOrderConfirmations {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async list(request: GetProductionLockRequest) {
    try {
      const service =
        this.commerce.service<CommerceOrderingServiceClient>('OrderingService');
      const response = await firstValueFrom(
        service
          .getOrderFinalConfirmations(request, this.commerce.metadata())
          .pipe(timeout(2000)),
      );
      return {
        confirmations: response.confirmations ?? [],
        productionBlock: response.productionBlock ?? undefined,
      };
    } catch (cause: unknown) {
      const code =
        cause && typeof cause === 'object' && 'code' in cause
          ? cause.code
          : undefined;
      if (code === status.NOT_FOUND)
        throw new NotFoundException('Order not found');
      if (code === status.PERMISSION_DENIED)
        throw new ForbiddenException('Order access denied');
      throw new ServiceUnavailableException(
        'Order confirmation verification unavailable',
        { cause },
      );
    }
  }
}
