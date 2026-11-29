import {
  Injectable,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { join } from 'node:path';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import {
  FULFILLMENT_PACKAGE,
  FULFILLMENT_SERVICE_NAME,
  PRODUCTION_PACKAGE,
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
import { createOutgoingGrpcMetadata } from '@app/logger';
import type { OperationsOrderProofs } from '../application/order-handover.use-cases';
import type { OperationsProductionProofs } from '../application/production-authorization.use-cases';

@Injectable()
export class GrpcOperationsOrderProofs
  implements OperationsOrderProofs, OperationsProductionProofs, OnModuleDestroy
{
  private readonly proxy?: ClientGrpcProxy;
  private readonly secret?: string;

  constructor(config: ConfigService) {
    const target = config.get<{ url: string; secret: string }>(
      'commerce.operationsClaimAccess',
    );
    if (target) {
      const protoRoot = join(process.cwd(), 'proto');
      this.secret = target.secret;
      this.proxy = new ClientGrpcProxy({
        url: target.url,
        package: [PRODUCTION_PACKAGE, FULFILLMENT_PACKAGE],
        protoPath: [
          join(protoRoot, 'operations/v1/production.proto'),
          join(protoRoot, 'operations/v1/fulfillment.proto'),
        ],
        loader: { includeDirs: [protoRoot], keepCase: false },
      });
    }
  }

  onModuleDestroy(): void {
    this.proxy?.close();
  }

  getFinalQc(request: MarkOrderReadyForHandoverRequest) {
    return this.call((proxy, metadata) =>
      proxy
        .getService<ProductionServiceClient>(PRODUCTION_SERVICE_NAME)
        .getOrderFinalQcProof(request, metadata),
    );
  }

  createLock(request: CreateProductionLockRequest) {
    return this.call((proxy, metadata) => {
      metadata.setOptions({ waitForReady: true });
      return proxy
        .getService<ProductionLockServiceClient>(PRODUCTION_LOCK_SERVICE_NAME)
        .createProductionLock(request, metadata);
    });
  }

  getWorkOrderStart(request: GetWorkOrderStartProofRequest) {
    return this.call((proxy, metadata) =>
      proxy
        .getService<ProductionLockServiceClient>(PRODUCTION_LOCK_SERVICE_NAME)
        .getWorkOrderStartProof(request, metadata),
    );
  }

  getHandover({ ringItemId, handoverId }: CompleteOrderAfterHandoverRequest) {
    return this.call((proxy, metadata) =>
      proxy
        .getService<FulfillmentServiceClient>(FULFILLMENT_SERVICE_NAME)
        .getFullOrderHandoverForRingItem({ ringItemId, handoverId }, metadata),
    );
  }

  private async call<T>(
    request: (
      proxy: ClientGrpcProxy,
      metadata: ReturnType<typeof createOutgoingGrpcMetadata>,
    ) => Observable<T>,
  ): Promise<T> {
    if (!this.proxy || !this.secret)
      throw new ServiceUnavailableException(
        'Operations order proofs are unavailable',
      );
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret);
    try {
      return await firstValueFrom(
        request(this.proxy, metadata).pipe(timeout(1500)),
      );
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Operations order proofs are unavailable',
        { cause },
      );
    }
  }
}
