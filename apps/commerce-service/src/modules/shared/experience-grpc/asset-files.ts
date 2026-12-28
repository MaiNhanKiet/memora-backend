import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import { isRecord, type OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_ASSET_SERVICE_NAME,
  RESOLVE_ASSETS_MAX,
  type CatalogAssetLink,
  type PlatformAssetServiceClient,
  type ResolvedAsset,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from './experience-grpc.token';

/** A page must not wait for its files: it is shown without them. */
const LINK_TIMEOUT_MS = 1500;

/** The stored files of Experience, by asset id. */
@Injectable()
export class AssetFiles {
  private readonly logger = new Logger(AssetFiles.name);

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  /** Sets `url` on the links of public files. Without an answer they stay as they are. */
  async attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    try {
      const files = await this.resolve(
        links.map(({ assetId }) => assetId),
        { verifyStored: false, timeoutMs: LINK_TIMEOUT_MS },
      );
      for (const link of links) {
        const url = files.get(link.assetId)?.url;
        if (url) link.url = url;
      }
    } catch (error: unknown) {
      this.logger.warn(`Answering without file links (${codeOf(error)})`);
    }
  }

  async resolve(
    assetIds: readonly string[],
    options: { verifyStored: boolean; timeoutMs: number },
  ): Promise<Map<string, ResolvedAsset>> {
    const ids = [...new Set(assetIds)];
    const files = new Map<string, ResolvedAsset>();
    for (let start = 0; start < ids.length; start += RESOLVE_ASSETS_MAX) {
      const client = this.connection.service<PlatformAssetServiceClient>(
        PLATFORM_ASSET_SERVICE_NAME,
      );
      const { items } = await firstValueFrom(
        client
          .resolveAssets(
            {
              ids: ids.slice(start, start + RESOLVE_ASSETS_MAX),
              verifyStored: options.verifyStored,
            },
            this.connection.metadata(),
          )
          .pipe(timeout(options.timeoutMs)),
      );
      for (const file of items ?? []) files.set(file.id, file);
    }
    return files;
  }
}

export function codeOf(error: unknown): string | number {
  if (isRecord(error) && typeof error.code === 'number') return error.code;
  return error instanceof Error ? error.name : 'unknown';
}
