import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  type CommerceOrderingServiceClient,
  type GetRingItemDetailsRequest,
} from '@app/contracts';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import type { MemoryProvisioningRingReader } from '../application/memory-provisioning-ring.port';

@Injectable()
export class GrpcMemoryProvisioningRingReader implements MemoryProvisioningRingReader {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async find(request: GetRingItemDetailsRequest) {
    if (!this.commerce.isConfigured) {
      throw new ServiceUnavailableException(
        'Ring item verification is unavailable',
      );
    }
    try {
      const ordering = this.commerce.service<CommerceOrderingServiceClient>(
        COMMERCE_ORDERING_SERVICE_NAME,
      );
      const item = await firstValueFrom(
        ordering
          .getRingItemDetails(request, this.commerce.metadata())
          .pipe(timeout(2000)),
      );
      if (item.id !== request.ringItemId || item.orderId !== request.orderId) {
        throw new Error('Commerce returned a different ring item or order');
      }
      return {
        personalizationPackage: item.personalizationPackage,
        memoryEnabled: item.memoryEnabled,
      };
    } catch (cause: unknown) {
      if (
        typeof cause === 'object' &&
        cause !== null &&
        'code' in cause &&
        cause.code === GrpcStatus.NOT_FOUND
      ) {
        return undefined;
      }
      throw new ServiceUnavailableException(
        'Ring item verification is unavailable',
        { cause },
      );
    }
  }
}
