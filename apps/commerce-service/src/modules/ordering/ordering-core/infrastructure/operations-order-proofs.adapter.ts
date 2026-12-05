import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  FULFILLMENT_SERVICE_NAME,
  DELIVERY_SERVICE_NAME,
  type DeliveryServiceClient,
  type DeliveryPickupFallbackRequest,
  PRODUCTION_SERVICE_NAME,
  PRODUCTION_LOCK_SERVICE_NAME,
  type ProductionLockServiceClient,
  type CreateProductionLockRequest,
  type GetWorkOrderStartProofRequest,
  type CompleteOrderAfterHandoverRequest,
  type FulfillmentServiceClient,
  type MarkOrderReadyForHandoverRequest,
  type ProductionServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { OperationsOrderProofs } from '../application/order-handover.use-cases';
import type { OperationsProductionProofs } from '../application/production-authorization.use-cases';

@Injectable()
export class GrpcOperationsOrderProofs
  implements OperationsOrderProofs, OperationsProductionProofs
{
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  getFinalQc(request: MarkOrderReadyForHandoverRequest) {
    return this.call((operations, metadata) =>
      operations
        .service<ProductionServiceClient>(PRODUCTION_SERVICE_NAME)
        .getOrderFinalQcProof(request, metadata),
    );
  }

  createLock(request: CreateProductionLockRequest) {
    return this.call((operations, metadata) => {
      metadata.setOptions({ waitForReady: true });
      return operations
        .service<ProductionLockServiceClient>(PRODUCTION_LOCK_SERVICE_NAME)
        .createProductionLock(request, metadata);
    });
  }

  getWorkOrderStart(request: GetWorkOrderStartProofRequest) {
    return this.call((operations, metadata) =>
      operations
        .service<ProductionLockServiceClient>(PRODUCTION_LOCK_SERVICE_NAME)
        .getWorkOrderStartProof(request, metadata),
    );
  }

  getHandover({ ringItemId, handoverId }: CompleteOrderAfterHandoverRequest) {
    return this.call((operations, metadata) =>
      operations
        .service<FulfillmentServiceClient>(FULFILLMENT_SERVICE_NAME)
        .getFullOrderHandoverForRingItem({ ringItemId, handoverId }, metadata),
    );
  }

  getRedeliveryFee(orderId: string, deliveryId: string) {
    return this.call((operations, metadata) =>
      operations
        .service<DeliveryServiceClient>(DELIVERY_SERVICE_NAME)
        .getRedeliveryPaymentContext({ orderId, deliveryId }, metadata),
    );
  }

  checkDeliveryPickupFallback(request: DeliveryPickupFallbackRequest) {
    return this.call((operations, metadata) =>
      operations
        .service<DeliveryServiceClient>(DELIVERY_SERVICE_NAME)
        .checkDeliveryPickupFallback(request, metadata),
    );
  }

  private async call<T>(
    request: (
      operations: OutboundGrpcConnection,
      metadata: Metadata,
    ) => Observable<T>,
  ): Promise<T> {
    if (!this.operations.isConfigured)
      throw new ServiceUnavailableException(
        'Operations order proofs are unavailable',
      );
    const metadata = this.operations.metadata();
    try {
      return await firstValueFrom(
        request(this.operations, metadata).pipe(timeout(1500)),
      );
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Operations order proofs are unavailable',
        { cause },
      );
    }
  }
}
