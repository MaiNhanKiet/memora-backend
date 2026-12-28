import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status, type ServiceError } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  type CancelUnclaimedOrderRequest,
  type CommerceOrderingServiceClient,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import type { UnclaimedOrderCancellation } from '../application/unclaimed-order-cancellation.port';

// The cancellation calls Operations back to stop production, so allow the Gateway deadline.
const CANCEL_TIMEOUT_MS = 4000;

/** gRPC adapter of the UNCLAIMED_ORDER_CANCELLATION port: Commerce CancelUnclaimedOrder. */
@Injectable()
export class CommerceUnclaimedOrderCancellationClient implements UnclaimedOrderCancellation {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async cancel(request: CancelUnclaimedOrderRequest) {
    const metadata = this.commerce.metadata();
    try {
      const service = this.commerce.service<CommerceOrderingServiceClient>(
        COMMERCE_ORDERING_SERVICE_NAME,
      );
      return await firstValueFrom(
        service
          .cancelUnclaimedOrder(request, metadata)
          .pipe(timeout(CANCEL_TIMEOUT_MS)),
      );
    } catch (cause: unknown) {
      const error = cause as Partial<ServiceError> | undefined;
      const message = error?.details || 'Order cancellation conditions failed';
      switch (error?.code) {
        case status.NOT_FOUND:
          throw new NotFoundException('Order not found');
        case status.FAILED_PRECONDITION:
        case status.ALREADY_EXISTS:
          throw new ConflictException(message);
        case status.INVALID_ARGUMENT:
          throw new BadRequestException(message);
        default:
          throw new ServiceUnavailableException(
            'Commerce order cancellation is unavailable',
            { cause },
          );
      }
    }
  }
}
