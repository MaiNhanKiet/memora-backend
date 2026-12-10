import { Inject, Injectable } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  SIGNATURE_ARTWORK_KINDS,
  type MemorySignatureArtwork,
  type PersonalizationArTargetServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { SignatureArtworkSigner } from '../application/signature-artwork-signer.port';

// The artwork only enriches a response that is already authorized; keep the wait short.
const SIGNATURE_ARTWORK_RPC_TIMEOUT_MS = 2000;

@Injectable()
export class GrpcSignatureArtworkSigner implements SignatureArtworkSigner {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async sign(ringItemId: string): Promise<MemorySignatureArtwork | undefined> {
    if (!this.operations.isConfigured) return undefined;
    try {
      const artwork = await firstValueFrom(
        this.operations
          .service<PersonalizationArTargetServiceClient>(
            PERSONALIZATION_AR_TARGET_SERVICE_NAME,
          )
          .getSignatureArtworkUrl({ ringItemId }, this.operations.metadata())
          .pipe(timeout(SIGNATURE_ARTWORK_RPC_TIMEOUT_MS)),
      );
      if (
        !artwork.svgUrl ||
        !artwork.expiresAt ||
        !(SIGNATURE_ARTWORK_KINDS as readonly string[]).includes(artwork.kind)
      ) {
        return undefined;
      }
      return {
        svgUrl: artwork.svgUrl,
        kind: artwork.kind,
        expiresAt: artwork.expiresAt,
      };
    } catch {
      return undefined;
    }
  }
}
