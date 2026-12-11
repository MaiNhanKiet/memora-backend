import { Inject, Injectable } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  type PersonalizationArTargetServiceClient,
  type RingDisplay,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { RingDisplayReader } from '../application/ring-display-reader.port';

// Commerce context + placement + signing: keep the scanner waiting at most this long.
const RING_DISPLAY_TIMEOUT_MS = 3000;

@Injectable()
export class OperationsRingDisplayReader implements RingDisplayReader {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async read(ringItemId: string): Promise<RingDisplay | undefined> {
    if (!this.operations.isConfigured) return undefined;
    try {
      const ring = await firstValueFrom(
        this.operations
          .service<PersonalizationArTargetServiceClient>(
            PERSONALIZATION_AR_TARGET_SERVICE_NAME,
          )
          .getRingDisplay({ ringItemId }, this.operations.metadata())
          .pipe(timeout(RING_DISPLAY_TIMEOUT_MS)),
      );
      return { ...ring, gemstones: ring.gemstones ?? [] };
    } catch {
      return undefined;
    }
  }
}
