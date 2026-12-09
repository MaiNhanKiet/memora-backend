import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  FULFILLMENT_SERVICE_NAME,
  type CancellationProductionSnapshot,
  type FulfillmentServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { OperationsCancellationControl } from '../application/order-cancellation.repository';

@Injectable()
export class GrpcOperationsCancellationControl implements OperationsCancellationControl {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  snapshot(orderId: string, allowPreLock = false) {
    return this.call((service) =>
      firstValueFrom(
        service
          .getCancellationProductionSnapshot(
            { orderId, ...(allowPreLock && { allowPreLock }) },
            this.connection.metadata(),
          )
          .pipe(timeout(2500)),
      ),
    );
  }

  stop(
    orderId: string,
    requestId: string,
    finalConfirmationId: string,
    preLock = false,
  ) {
    return this.call((service) =>
      firstValueFrom(
        service
          .stopOrderForCancellation(
            {
              orderId,
              requestId,
              finalConfirmationId,
              ...(preLock && { preLock }),
            },
            this.connection.metadata(),
          )
          .pipe(timeout(4000)),
      ),
    );
  }

  private async call(
    action: (
      service: FulfillmentServiceClient,
    ) => Promise<CancellationProductionSnapshot>,
  ) {
    if (!this.connection.isConfigured)
      throw new ServiceUnavailableException(
        'Operations cancellation control unavailable',
      );
    try {
      return await action(
        this.connection.service<FulfillmentServiceClient>(
          FULFILLMENT_SERVICE_NAME,
        ),
      );
    } catch (cause: unknown) {
      const code =
        cause && typeof cause === 'object' && 'code' in cause
          ? cause.code
          : undefined;
      if (code === status.FAILED_PRECONDITION || code === status.ALREADY_EXISTS)
        throw new ConflictException(
          'Operations could not confirm cancellation eligibility',
          { cause },
        );
      throw new ServiceUnavailableException(
        'Operations cancellation control unavailable',
        { cause },
      );
    }
  }
}
