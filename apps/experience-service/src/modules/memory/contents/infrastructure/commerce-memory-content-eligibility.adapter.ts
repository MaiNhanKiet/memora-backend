import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  type CommerceOrderingServiceClient,
  type VerifiedActor,
} from '@app/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import type { MemoryContentEligibility } from '../application/memory-content-eligibility.port';

@Injectable()
export class CommerceMemoryContentEligibility implements MemoryContentEligibility {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async check(ringItemId: string, actor: VerifiedActor): Promise<boolean> {
    if (!this.commerce.isConfigured) {
      throw new ServiceUnavailableException(
        'Memory order eligibility is unavailable',
      );
    }
    try {
      const ordering = this.commerce.service<CommerceOrderingServiceClient>(
        COMMERCE_ORDERING_SERVICE_NAME,
      );
      const result = await firstValueFrom(
        ordering
          .getMemoryContentEligibility(
            { ringItemId, actor },
            this.commerce.metadata(),
          )
          .pipe(timeout(2000)),
      );
      return result.eligible === true;
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Memory order eligibility is unavailable',
        { cause },
      );
    }
  }
}
