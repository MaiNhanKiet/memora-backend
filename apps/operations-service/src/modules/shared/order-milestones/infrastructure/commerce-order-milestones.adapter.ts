import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  type CommerceOrderingServiceClient,
  type CompleteOrderAfterHandoverRequest,
  type CheckDeliveryPaymentCutoffRequest,
  type SwitchReturnedDeliveryToPickupRequest,
  type GetSoldRingEntitlementContextRequest,
  type GetOrderDeliveryContextRequest,
  type BeginHandoverRecoveryRequest,
  type MarkOrderReadyForHandoverRequest,
  type MarkOrderProductionStartedRequest,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../commerce-grpc/commerce-grpc.module';
import type { OrderMilestones } from '../order-milestones.port';

// A write may follow a context lookup before the Gateway's five-second deadline.
const ORDER_CONTEXT_TIMEOUT_MS = 1500;
const ORDER_TRANSITION_TIMEOUT_MS = 2500;
/** Commerce GetOrderNumbers accepts at most 200 ids. */
const ORDER_NUMBERS_BATCH = 200;

/** gRPC adapter of the ORDER_MILESTONES port: Commerce CommerceOrderingService. */
@Injectable()
export class CommerceOrderMilestonesClient implements OrderMilestones {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  getContext(orderId: string) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getPickupOrderContext({ orderId }, metadata),
    );
  }

  async getOrderNumbers(
    orderIds: readonly string[],
  ): Promise<Map<string, string>> {
    const numbers = new Map<string, string>();
    const ids = [...new Set(orderIds.map((id) => id.toLowerCase()))];
    for (let start = 0; start < ids.length; start += ORDER_NUMBERS_BATCH) {
      const response = await this.call(
        ORDER_CONTEXT_TIMEOUT_MS,
        (service, metadata) =>
          service.getOrderNumbers(
            { orderIds: ids.slice(start, start + ORDER_NUMBERS_BATCH) },
            metadata,
          ),
      );
      for (const item of response.items ?? []) {
        numbers.set(item.orderId.toLowerCase(), item.orderNo);
      }
    }
    return numbers;
  }

  checkDeliveryPaymentCutoff(request: CheckDeliveryPaymentCutoffRequest) {
    return this.call(15000, (service, metadata) =>
      service.checkDeliveryPaymentCutoff(request, metadata),
    );
  }

  switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
  ) {
    return this.call(ORDER_TRANSITION_TIMEOUT_MS, (service, metadata) =>
      service.switchReturnedDeliveryToPickup(request, metadata),
    );
  }

  getDeliveryContext(request: GetOrderDeliveryContextRequest) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getOrderDeliveryContext(request, metadata),
    );
  }

  getClaimFinanceStatus(claimId: string) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getClaimFinanceStatus({ claimId }, metadata),
    );
  }

  getSoldRingEntitlements(request: GetSoldRingEntitlementContextRequest) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getSoldRingEntitlementContext(request, metadata),
    );
  }

  getProductionContext(orderId: string) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getOrderProductionContext({ orderId }, metadata),
    );
  }

  markProductionStarted(request: MarkOrderProductionStartedRequest) {
    return this.call(ORDER_TRANSITION_TIMEOUT_MS, (service, metadata) =>
      service.markOrderProductionStarted(request, metadata),
    );
  }

  beginRecovery(request: BeginHandoverRecoveryRequest) {
    return this.call(ORDER_TRANSITION_TIMEOUT_MS, (service, metadata) =>
      service.beginHandoverRecovery(request, metadata),
    );
  }

  markReady(request: MarkOrderReadyForHandoverRequest) {
    return this.call(ORDER_TRANSITION_TIMEOUT_MS, (service, metadata) =>
      service.markOrderReadyForHandover(request, metadata),
    );
  }

  complete(request: CompleteOrderAfterHandoverRequest) {
    return this.call(ORDER_TRANSITION_TIMEOUT_MS, (service, metadata) =>
      service.completeOrderAfterHandover(request, metadata),
    );
  }

  private async call<T>(
    timeoutMs: number,
    request: (
      service: CommerceOrderingServiceClient,
      metadata: Metadata,
    ) => Observable<T>,
  ): Promise<T> {
    const metadata = this.commerce.metadata();
    try {
      const service = this.commerce.service<CommerceOrderingServiceClient>(
        COMMERCE_ORDERING_SERVICE_NAME,
      );
      return await firstValueFrom(
        request(service, metadata).pipe(timeout(timeoutMs)),
      );
    } catch (cause: unknown) {
      const code = (cause as Partial<ServiceError> | undefined)?.code;
      if (code === status.NOT_FOUND)
        throw new NotFoundException('Order not found');
      if (
        code === status.FAILED_PRECONDITION ||
        code === status.ALREADY_EXISTS
      ) {
        throw new ConflictException(
          'Order milestone conditions are not satisfied',
        );
      }
      throw new ServiceUnavailableException(
        'Commerce order milestones are unavailable',
        { cause },
      );
    }
  }
}
