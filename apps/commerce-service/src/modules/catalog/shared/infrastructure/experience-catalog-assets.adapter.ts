import { Inject, Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  CATALOG_REASONS,
  PLATFORM_ASSET_SERVICE_NAME,
  type CatalogAssetLink,
  type PlatformAssetServiceClient,
} from '@app/contracts';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.token';
import type {
  AssetUse,
  CatalogAssets,
  GlbNodes,
} from '../application/catalog-assets.port';

const CHECK_TIMEOUT_MS = 10_000;
const GLB_CONCURRENCY = 10;

@Injectable()
export class ExperienceCatalogAssetsAdapter implements CatalogAssets {
  private readonly logger = new Logger(ExperienceCatalogAssetsAdapter.name);

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
    private readonly files: AssetFiles,
  ) {}

  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachUrls(links);
  }

  async findUnusable(uses: readonly AssetUse[]): Promise<AssetUse[]> {
    const files = await this.check(() =>
      this.files.resolve(
        uses.map(({ assetId }) => assetId),
        { verifyStored: true, timeoutMs: CHECK_TIMEOUT_MS },
      ),
    );
    return uses.filter(({ assetId, type }) => {
      const file = files.get(assetId);
      return file?.assetType !== type || file.isPrivate || !file.stored;
    });
  }

  async readGlbs(
    assetIds: Iterable<string>,
  ): Promise<ReadonlyMap<string, GlbNodes>> {
    const ids = [...new Set(assetIds)];
    const glbs = new Map<string, GlbNodes>();
    for (let start = 0; start < ids.length; start += GLB_CONCURRENCY) {
      await Promise.all(
        ids.slice(start, start + GLB_CONCURRENCY).map(async (id) => {
          glbs.set(id, await this.check(() => this.readGlb(id)));
        }),
      );
    }
    return glbs;
  }

  private async readGlb(assetId: string): Promise<GlbNodes> {
    try {
      const { nodeNames, problem } = await this.call(
        (client, metadata) => client.readGlbStructure({ assetId }, metadata),
        CHECK_TIMEOUT_MS,
      );
      return problem ? { problem } : { nodeNames: new Set(nodeNames) };
    } catch (error: unknown) {
      const code = codeOf(error);
      // ASSET_NOT_FOUND and ASSET_NOT_UPLOADED.
      if (code === GrpcStatus.NOT_FOUND || code === GrpcStatus.ALREADY_EXISTS) {
        return { problem: 'MISSING' };
      }
      throw error;
    }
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

  private async check<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      this.logger.error(`A catalog file was not checked (${codeOf(error)})`);
      // An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx.
      throw new RpcException({
        code: GrpcStatus.UNAVAILABLE,
        message: CATALOG_REASONS.ASSET_CHECK_UNAVAILABLE,
      });
    }
  }
}
