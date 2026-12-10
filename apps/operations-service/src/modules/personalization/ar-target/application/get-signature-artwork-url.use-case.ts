import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  GetSignatureArtworkUrlRequest,
  GetSignatureArtworkUrlResponse,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  SIGNATURE_ARTWORK_READER,
  type SignatureArtworkReader,
} from './signature-artwork.port';
import { AR_TARGET_URL_SECONDS } from './get-ar-target-urls.use-case';

export const SignatureArtworkReason = {
  INVALID_RING_ITEM: 'INVALID_RING_ITEM',
  SIGNATURE_ARTWORK_NOT_FOUND: 'SIGNATURE_ARTWORK_NOT_FOUND',
  SIGNATURE_ARTWORK_STORAGE_UNAVAILABLE:
    'SIGNATURE_ARTWORK_STORAGE_UNAVAILABLE',
} as const;

/**
 * MK-SIG. Internal (Experience, after it checked who may see the card). Signs a 900 s read URL
 * of the processed engraving SVG of the ring's production-locked version: what the laser engraves,
 * never the raw fingerprint image or audio.
 */
@Injectable()
export class GetSignatureArtworkUrlUseCase {
  private readonly logger = new Logger(GetSignatureArtworkUrlUseCase.name);

  constructor(
    @Inject(SIGNATURE_ARTWORK_READER)
    private readonly artworks: SignatureArtworkReader,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    request: GetSignatureArtworkUrlRequest,
  ): Promise<GetSignatureArtworkUrlResponse> {
    if (!isUUID(request.ringItemId)) {
      throw new BadRequestException(SignatureArtworkReason.INVALID_RING_ITEM);
    }
    const artwork = await this.artworks.lockedArtwork(
      request.ringItemId.toLowerCase(),
    );
    if (!artwork) {
      throw new NotFoundException(
        SignatureArtworkReason.SIGNATURE_ARTWORK_NOT_FOUND,
      );
    }
    try {
      if (!(await this.storage.objectExists(artwork.assetKey))) {
        throw new NotFoundException(
          SignatureArtworkReason.SIGNATURE_ARTWORK_NOT_FOUND,
        );
      }
      const signed = await this.storage.presignGet(artwork.assetKey, {
        expiresInSeconds: AR_TARGET_URL_SECONDS,
        contentType: 'image/svg+xml',
      });
      return {
        svgUrl: signed.url,
        kind: artwork.kind,
        expiresAt: signed.expiresAt.toISOString(),
      };
    } catch (error: unknown) {
      if (error instanceof NotFoundException) throw error;
      this.logger.warn(
        `Signature artwork URL was not signed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        SignatureArtworkReason.SIGNATURE_ARTWORK_STORAGE_UNAVAILABLE,
      );
    }
  }
}
