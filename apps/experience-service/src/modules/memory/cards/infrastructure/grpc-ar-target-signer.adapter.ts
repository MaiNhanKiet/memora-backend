import { Inject, Injectable } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  type ArTargetUrls,
  type PersonalizationArTargetServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { ArTargetSigner } from '../application/ar-target-signer.port';

// The AR target only enriches a response that is already authorized; keep the wait short.
const AR_TARGET_RPC_TIMEOUT_MS = 2000;

@Injectable()
export class GrpcArTargetSigner implements ArTargetSigner {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async sign(arTargetAssetKey: string): Promise<ArTargetUrls | undefined> {
    if (!this.operations.isConfigured) return undefined;
    try {
      const urls = await firstValueFrom(
        this.operations
          .service<PersonalizationArTargetServiceClient>(
            PERSONALIZATION_AR_TARGET_SERVICE_NAME,
          )
          .getArTargetUrls({ arTargetAssetKey }, this.operations.metadata())
          .pipe(timeout(AR_TARGET_RPC_TIMEOUT_MS)),
      );
      if (!urls.imageUrl || !urls.manifestUrl || !urls.expiresAt) {
        return undefined;
      }
      return {
        imageUrl: urls.imageUrl,
        manifestUrl: urls.manifestUrl,
        expiresAt: urls.expiresAt,
      };
    } catch {
      return undefined;
    }
  }
}
