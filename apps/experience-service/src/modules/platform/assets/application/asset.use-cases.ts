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
  RESOLVE_ASSETS_MAX,
  SERVICE_UPLOAD_RULES,
  assetUploadProblem,
  type AssetType,
  type CreateAssetUploadRequest,
  type CreateAssetUploadResponse,
  type DeleteAssetsRequest,
  type DeleteAssetsResponse,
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
import { assetStorageKey } from './asset-storage-key';
import { readGlbNodeNames } from './glb-structure';

const UPLOAD_LINK_SECONDS = 15 * 60;
const READ_LINK_SECONDS = 10 * 60;
const FINGERPRINT_LINK_SECONDS = 60;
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

  /**
   * The Gateway has checked the permission of the file type, and refuses an artwork and a fingerprint:
   * only another service stores one.
   */
  async createUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const { assetType, mimeType, sizeBytes, isPrivate = true } = request;
    if (request.isPersonal && !isPrivate) {
      throw new BadRequestException('A personal file is private');
    }
    const problem = assetUploadProblem(
      { assetType, mimeType, sizeBytes, isPrivate },
      SERVICE_UPLOAD_RULES,
    );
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
    const storageKey = assetStorageKey({
      id,
      assetType,
      isPrivate,
      isPersonal: request.isPersonal === true,
      fileName,
      extension: SERVICE_UPLOAD_RULES[assetType]?.mimeTypes[mimeType] ?? 'bin',
      createdAt: new Date(),
    });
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
   * nothing. A fingerprint is only opened when a service asks for one, never for its owner (PER-03).
   */
  async getUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const isFingerprint = request.fingerprint === true;
    const asset = isUUID(request.assetId)
      ? await this.assets.find(request.assetId.toLowerCase())
      : undefined;
    if (
      asset === undefined ||
      (asset.assetType === 'FINGERPRINT') !== isFingerprint ||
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
      this.storage.presignRead(
        asset.storageKey,
        asset,
        isFingerprint ? FINGERPRINT_LINK_SECONDS : READ_LINK_SECONDS,
      ),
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
   * `withPrivateLinks` also opens private models and artworks. Never another type: a recording or a
   * fingerprint is for its owner only (PER-03, PER-09).
   */
  async resolve(request: ResolveAssetsRequest): Promise<ResolveAssetsResponse> {
    const ids = readIds(request.ids);
    const verify = request.verifyStored === true;
    if (verify && !this.storage.available) throw storageUnavailable();
    const found = ids.length === 0 ? [] : await this.assets.findMany(ids);
    const withPrivate = request.withPrivateLinks === true;
    if (
      withPrivate &&
      !found.every(({ assetType }) => mayBeShared(assetType))
    ) {
      throw new BadRequestException(
        'Private links are only for MODEL_3D and ARTWORK',
      );
    }
    const signedAt = new Date();
    signedAt.setUTCMinutes(0, 0, 0);

    const items = await inBatches(found, (asset) =>
      this.toResolved(asset, { verify, withPrivate, signedAt }),
    );
    return { items };
  }

  /**
   * The objects first: when the storage fails the rows still say that there is something to delete,
   * and the call can be repeated. A DOCUMENT stays: the advice chat may have to read it again (PLA-02),
   * and no other service owns one.
   */
  async delete(request: DeleteAssetsRequest): Promise<DeleteAssetsResponse> {
    const ids = readIds(request.ids);
    const found = (
      ids.length === 0 ? [] : await this.assets.findMany(ids)
    ).filter(({ assetType }) => assetType !== 'DOCUMENT');
    if (found.length === 0) return {};
    if (!this.storage.available) throw storageUnavailable();
    await inBatches(found, ({ storageKey }) =>
      this.fromStorage(() => this.storage.delete(storageKey)),
    );
    await this.assets.markDeleted(found.map(({ id }) => id));
    return {};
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
    options: { verify: boolean; withPrivate: boolean; signedAt: Date },
  ): Promise<ResolvedAsset> {
    const { verify, withPrivate, signedAt } = options;
    const isPublic = !asset.isPrivate && asset.assetType !== 'FINGERPRINT';
    const link =
      (isPublic || withPrivate) && this.storage.available
        ? await this.fromStorage(() =>
            isPublic
              ? this.storage.presignRead(
                  asset.storageKey,
                  asset,
                  PUBLIC_LINK_SECONDS,
                  signedAt,
                )
              : this.storage.presignRead(
                  asset.storageKey,
                  asset,
                  READ_LINK_SECONDS,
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
      uploadedByUserId: asset.uploadedByUserId,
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

/** Private files other services may show to whoever works on the ring. */
function mayBeShared(assetType: AssetType): boolean {
  return assetType === 'MODEL_3D' || assetType === 'ARTWORK';
}

/** An id that is not a UUID belongs to no file. */
function readIds(ids: readonly string[] = []): string[] {
  const unique = new Set(
    ids.filter((id) => isUUID(id)).map((id) => id.toLowerCase()),
  );
  if (unique.size > RESOLVE_ASSETS_MAX) {
    throw new BadRequestException(
      `ids must have at most ${RESOLVE_ASSETS_MAX} items`,
    );
  }
  return [...unique];
}

async function inBatches<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += STORAGE_CONCURRENCY) {
    const batch = items.slice(start, start + STORAGE_CONCURRENCY);
    results.push(...(await Promise.all(batch.map(work))));
  }
  return results;
}

/** An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx. */
function storageUnavailable(): RpcException {
  return new RpcException({
    code: GrpcStatus.UNAVAILABLE,
    message: ASSET_REASONS.STORAGE_UNAVAILABLE,
  });
}
