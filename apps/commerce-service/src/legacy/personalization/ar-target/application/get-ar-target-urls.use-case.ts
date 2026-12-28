import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  GetArTargetUrlsRequest,
  GetArTargetUrlsResponse,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import { arTargetManifestKey, isArTargetPngKey } from './ar-target-key';

export const AR_TARGET_URL_SECONDS = 900;

export const ArTargetReason = {
  INVALID_AR_TARGET_KEY: 'INVALID_AR_TARGET_KEY',
  AR_TARGET_NOT_FOUND: 'AR_TARGET_NOT_FOUND',
  AR_TARGET_STORAGE_UNAVAILABLE: 'AR_TARGET_STORAGE_UNAVAILABLE',
} as const;

/**
 * A7. Internal (Experience, after it checked who may see the card). Signs 900 s read URLs of
 * `target.png` and its sibling `target.json`. Only keys under `personalization/ar/` of the
 * exact shape the worker writes are accepted, so this cannot be used to sign other objects.
 */
@Injectable()
export class GetArTargetUrlsUseCase {
  private readonly logger = new Logger(GetArTargetUrlsUseCase.name);

  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse> {
    const pngKey = request.arTargetAssetKey;
    if (!isArTargetPngKey(pngKey)) {
      throw new BadRequestException(ArTargetReason.INVALID_AR_TARGET_KEY);
    }
    const manifestKey = arTargetManifestKey(pngKey);
    try {
      const [pngExists, manifestExists] = await Promise.all([
        this.storage.objectExists(pngKey),
        this.storage.objectExists(manifestKey),
      ]);
      if (!pngExists || !manifestExists) {
        throw new NotFoundException(ArTargetReason.AR_TARGET_NOT_FOUND);
      }
      const [image, manifest] = await Promise.all([
        this.storage.presignGet(pngKey, {
          expiresInSeconds: AR_TARGET_URL_SECONDS,
          contentType: 'image/png',
        }),
        this.storage.presignGet(manifestKey, {
          expiresInSeconds: AR_TARGET_URL_SECONDS,
          contentType: 'application/json',
        }),
      ]);
      const expiresAt =
        image.expiresAt.getTime() <= manifest.expiresAt.getTime()
          ? image.expiresAt
          : manifest.expiresAt;
      return {
        imageUrl: image.url,
        manifestUrl: manifest.url,
        expiresAt: expiresAt.toISOString(),
      };
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.warn(
        `AR target URLs were not signed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        ArTargetReason.AR_TARGET_STORAGE_UNAVAILABLE,
      );
    }
  }
}
