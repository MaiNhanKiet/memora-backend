import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ASSET_FILE_NAME_MAX_LENGTH,
  ASSET_REASONS,
  ASSET_UPLOAD_RULES,
  RESOLVE_ASSETS_MAX,
  assetUploadProblem,
  type CreateAssetUploadRequest,
  type CreateAssetUploadResponse,
  type GetAssetUrlRequest,
  type GetAssetUrlResponse,
  type ReadGlbStructureRequest,
  type ReadGlbStructureResponse,
  type ResolveAssetsRequest,
  type ResolveAssetsResponse,
  type ResolvedAsset,
} from '@app/contracts';
import {
  ASSET_REPOSITORY,
  type Asset,
  type AssetRepository,
} from './asset.repository';
import { ASSET_STORAGE, type AssetStorage } from './asset-storage.port';
import { readGlbNodeNames } from './glb-structure';

const UPLOAD_LINK_SECONDS = 15 * 60;
const READ_LINK_SECONDS = 10 * 60;
/** Signed at the start of the hour, so a link always has at least one hour left. */
const PUBLIC_LINK_SECONDS = 2 * 60 * 60;
const STORAGE_CONCURRENCY = 20;
/** Control characters and path separators. */
// eslint-disable-next-line no-control-regex
const BAD_FILE_NAME = /[\u0000-\u001f\u007f/\\]/;

@Injectable()
export class AssetUseCases {
  private readonly logger = new Logger(AssetUseCases.name);

  constructor(
    @Inject(ASSET_REPOSITORY) private readonly assets: AssetRepository,
    @Inject(ASSET_STORAGE) private readonly storage: AssetStorage,
  ) {}

  /** The Gateway has checked the permission of the file type. */
  async createUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const { assetType, mimeType, sizeBytes, isPrivate = true } = request;
    const problem = assetUploadProblem({
      assetType,
      mimeType,
      sizeBytes,
      isPrivate,
    });
    if (problem !== undefined) throw new BadRequestException(problem);
    const fileName = request.fileName.trim();
    if (
      fileName === '' ||
      fileName.length > ASSET_FILE_NAME_MAX_LENGTH ||
      BAD_FILE_NAME.test(fileName)
    ) {
      throw new BadRequestException('fileName is not valid');
    }
    if (!this.storage.available) throw storageUnavailable();

    const id = randomUUID();
    const extension = ASSET_UPLOAD_RULES[assetType].mimeTypes[mimeType];
    // Never the name the user gave: it may say something about them.
    const storageKey = `assets/${assetType.toLowerCase()}/${new Date().getUTCFullYear()}/${id}.${extension}`;
    await this.assets.create({
      id,
      assetType,
      storageKey,
      fileName,
      mimeType,
      sizeBytes,
      isPrivate,
      uploadedByUserId: actor.userId,
    });
    const link = await this.fromStorage(() =>
      this.storage.presignUpload(
        storageKey,
        { mimeType, sizeBytes },
        UPLOAD_LINK_SECONDS,
      ),
    );
    return {
      assetId: id,
      uploadUrl: link.url,
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /**
   * A public file, or a file the caller uploaded. Everything else is "not found", so an id tells
   * nothing. A fingerprint is never opened here (PER-03).
   */
  async getUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const asset = isUUID(request.assetId)
      ? await this.assets.find(request.assetId.toLowerCase())
      : undefined;
    if (
      asset === undefined ||
      asset.assetType === 'FINGERPRINT' ||
      (asset.isPrivate && asset.uploadedByUserId !== actor.userId)
    ) {
      throw new NotFoundException(ASSET_REASONS.NOT_FOUND);
    }
    if (!this.storage.available) throw storageUnavailable();
    if (
      !(await this.fromStorage(() => this.storage.exists(asset.storageKey)))
    ) {
      throw new ConflictException(ASSET_REASONS.NOT_UPLOADED);
    }
    const link = await this.fromStorage(() =>
      this.storage.presignRead(asset.storageKey, asset, READ_LINK_SECONDS),
    );
    return {
      url: link.url,
      expiresAt: link.expiresAt.toISOString(),
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
    };
  }

  /**
   * For other services: which of these files exist, and a link for the public ones. Without
   * `verifyStored` it still answers when the storage is off, only without links.
   */
  async resolve(request: ResolveAssetsRequest): Promise<ResolveAssetsResponse> {
    const ids = [
      ...new Set(
        (request.ids ?? [])
          .filter((id) => isUUID(id))
          .map((id) => id.toLowerCase()),
      ),
    ];
    if (ids.length > RESOLVE_ASSETS_MAX) {
      throw new BadRequestException(
        `ids must have at most ${RESOLVE_ASSETS_MAX} items`,
      );
    }
    const verify = request.verifyStored === true;
    if (verify && !this.storage.available) throw storageUnavailable();
    const found = ids.length === 0 ? [] : await this.assets.findMany(ids);
    const signedAt = new Date();
    signedAt.setUTCMinutes(0, 0, 0);

    const items: ResolvedAsset[] = [];
    for (let start = 0; start < found.length; start += STORAGE_CONCURRENCY) {
      const batch = found.slice(start, start + STORAGE_CONCURRENCY);
      items.push(
        ...(await Promise.all(
          batch.map((asset) => this.toResolved(asset, verify, signedAt)),
        )),
      );
    }
    return { items };
  }

  async readGlbStructure(
    request: ReadGlbStructureRequest,
  ): Promise<ReadGlbStructureResponse> {
    const asset = isUUID(request.assetId)
      ? await this.assets.find(request.assetId.toLowerCase())
      : undefined;
    if (asset?.assetType !== 'MODEL_3D') {
      throw new NotFoundException(ASSET_REASONS.NOT_FOUND);
    }
    if (!this.storage.available) throw storageUnavailable();
    const structure = await this.fromStorage(() =>
      readGlbNodeNames((start, end) =>
        this.storage.readRange(asset.storageKey, start, end),
      ),
    );
    if (structure === undefined) {
      throw new ConflictException(ASSET_REASONS.NOT_UPLOADED);
    }
    return structure;
  }

  private async toResolved(
    asset: Asset,
    verify: boolean,
    signedAt: Date,
  ): Promise<ResolvedAsset> {
    const isPublic = !asset.isPrivate && asset.assetType !== 'FINGERPRINT';
    const link =
      isPublic && this.storage.available
        ? await this.fromStorage(() =>
            this.storage.presignRead(
              asset.storageKey,
              asset,
              PUBLIC_LINK_SECONDS,
              signedAt,
            ),
          )
        : undefined;
    return {
      id: asset.id,
      assetType: asset.assetType,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      isPrivate: asset.isPrivate,
      ...(verify && {
        stored: await this.fromStorage(() =>
          this.storage.exists(asset.storageKey),
        ),
      }),
      ...(link !== undefined && { url: link.url }),
    };
  }

  private async fromStorage<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error: unknown) {
      this.logger.error(
        `Object storage failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      throw storageUnavailable();
    }
  }
}

/** An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
function storageUnavailable(): RpcException {
  return new RpcException({
    code: GrpcStatus.UNAVAILABLE,
    message: ASSET_REASONS.STORAGE_UNAVAILABLE,
  });
}
