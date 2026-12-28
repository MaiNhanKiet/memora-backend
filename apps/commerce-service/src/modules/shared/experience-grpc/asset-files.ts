import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { isRecord, type OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_ASSET_SERVICE_NAME,
  RESOLVE_ASSETS_MAX,
  type CatalogAssetLink,
  type CreateAssetUploadRequest,
  type CreateAssetUploadResponse,
  type GetAssetUrlResponse,
  type PlatformAssetServiceClient,
  type ResolvedAsset,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from './experience-grpc.token';

/** A page must not wait for its files: it is shown without them. */
const LINK_TIMEOUT_MS = 1500;
const DELETE_TIMEOUT_MS = 15_000;
const SIGN_TIMEOUT_MS = 5000;

/** The stored files of Experience, by asset id. */
@Injectable()
export class AssetFiles {
  private readonly logger = new Logger(AssetFiles.name);

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  /** Sets `url` on the links of public files. Without an answer they stay as they are. */
  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.attach(links, false);
  }

  /**
   * The same for models and artworks, private ones included: for the customer who owns them and for
   * staff who work on the ring. The links end after ten minutes.
   */
  attachPrivateUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.attach(links, true);
  }

  private async attach(
    links: readonly CatalogAssetLink[],
    withPrivateLinks: boolean,
  ): Promise<void> {
    if (links.length === 0) return;
    try {
      const files = await this.resolve(
        links.map(({ assetId }) => assetId),
        { verifyStored: false, withPrivateLinks, timeoutMs: LINK_TIMEOUT_MS },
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
    options: {
      verifyStored: boolean;
      withPrivateLinks?: boolean;
      timeoutMs: number;
    },
  ): Promise<Map<string, ResolvedAsset>> {
    const ids = [...new Set(assetIds)];
    const files = new Map<string, ResolvedAsset>();
    for (let start = 0; start < ids.length; start += RESOLVE_ASSETS_MAX) {
      const { items } = await this.call(
        (client, metadata) =>
          client.resolveAssets(
            {
              ids: ids.slice(start, start + RESOLVE_ASSETS_MAX),
              verifyStored: options.verifyStored,
              withPrivateLinks: options.withPrivateLinks,
            },
            metadata,
          ),
        options.timeoutMs,
      );
      for (const file of items ?? []) files.set(file.id, file);
    }
    return files;
  }

  /** At most RESOLVE_ASSETS_MAX ids. Rejects when a file may still be stored; can be repeated. */
  async delete(ids: readonly string[]): Promise<void> {
    await this.call(
      (client, metadata) => client.deleteAssets({ ids: [...ids] }, metadata),
      DELETE_TIMEOUT_MS,
    );
  }

  /** Never rejects: for files that nothing points at any more. What stays is only logged. */
  async discard(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.delete(ids);
    } catch (error: unknown) {
      this.logger.warn(
        `${ids.length} unused files may still be stored (${codeOf(error)})`,
      );
    }
  }

  /** The row of a new file and the link to send it to. */
  createUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse> {
    return this.call(
      (client, metadata) => client.createAssetUpload(request, metadata),
      SIGN_TIMEOUT_MS,
    );
  }

  /** A short link to a file of this account. */
  getUrl(userId: string, assetId: string): Promise<GetAssetUrlResponse> {
    return this.call(
      (client, metadata) =>
        client.getAssetUrl({ actor: { userId }, assetId }, metadata),
      SIGN_TIMEOUT_MS,
    );
  }

  /** One minute, for the staff who take the print and to draw it. Never for its owner (PER-03). */
  getFingerprintUrl(
    userId: string,
    assetId: string,
  ): Promise<GetAssetUrlResponse> {
    return this.call(
      (client, metadata) =>
        client.getAssetUrl(
          { actor: { userId }, assetId, fingerprint: true },
          metadata,
        ),
      SIGN_TIMEOUT_MS,
    );
  }

  private call<T>(
    send: (
      client: PlatformAssetServiceClient,
      metadata: ReturnType<OutboundGrpcConnection['metadata']>,
    ) => Observable<T>,
    timeoutMs: number,
  ): Promise<T> {
    const client = this.connection.service<PlatformAssetServiceClient>(
      PLATFORM_ASSET_SERVICE_NAME,
    );
    return firstValueFrom(
      send(client, this.connection.metadata()).pipe(timeout(timeoutMs)),
    );
  }
}

export function codeOf(error: unknown): string | number {
  if (isRecord(error) && typeof error.code === 'number') return error.code;
  return error instanceof Error ? error.name : 'unknown';
}
