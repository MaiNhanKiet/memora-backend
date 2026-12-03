import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { join } from 'node:path';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  type CommerceOrderingServiceClient,
  type CompleteOrderAfterHandoverRequest,
  type GetOrderDeliveryContextRequest,
  type MarkOrderReadyForHandoverRequest,
  type MarkOrderProductionStartedRequest,
} from '@app/contracts';
import { createOutgoingGrpcMetadata } from '@app/logger';
import type { OrderMilestones } from '../order-milestones.port';

// A write may follow a context lookup before the Gateway's five-second deadline.
const ORDER_CONTEXT_TIMEOUT_MS = 1500;
const ORDER_TRANSITION_TIMEOUT_MS = 2500;

/** gRPC adapter of the ORDER_MILESTONES port: Commerce CommerceOrderingService. */
@Injectable()
export class CommerceOrderMilestonesClient
  implements OrderMilestones, OnModuleDestroy
{
  private readonly proxy: ClientGrpcProxy;
  private readonly secret: string;

  constructor(config: ConfigService) {
    const protoRoot = join(process.cwd(), 'proto');
    this.secret = config.getOrThrow<string>(
      'operations.commerceInternalGrpcSecret',
    );
    this.proxy = new ClientGrpcProxy({
      url: config.getOrThrow<string>('operations.commerceGrpcUrl'),
      package: 'memora.commerce.v1',
      protoPath: join(protoRoot, 'commerce/v1/ordering.proto'),
      loader: { includeDirs: [protoRoot], keepCase: false },
    });
  }

  onModuleDestroy(): void {
    this.proxy.close();
  }

  getContext(orderId: string) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getPickupOrderContext({ orderId }, metadata),
    );
  }

  getDeliveryContext(request: GetOrderDeliveryContextRequest) {
    return this.call(ORDER_CONTEXT_TIMEOUT_MS, (service, metadata) =>
      service.getOrderDeliveryContext(request, metadata),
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
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret);
    try {
      const service = this.proxy.getService<CommerceOrderingServiceClient>(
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
