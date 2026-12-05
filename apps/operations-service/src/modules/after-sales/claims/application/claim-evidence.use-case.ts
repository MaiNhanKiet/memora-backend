import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ClaimImageSpec, ClaimPrivateFile } from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  ObjectTooLargeError,
  type ObjectStoragePort,
} from '../../../personalization/shared/object-storage/object-storage.port';

const MAX_PHOTO_BYTES = 10_000_000;
export const CLAIM_DOCUMENT_MAX_BYTES = 3_000_000;
const IMAGE_TYPES = new Map([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);

function matchesType(bytes: Buffer, type: string) {
  switch (type) {
    case 'image/jpeg':
      return (
        bytes.length >= 16 &&
        bytes[0] === 255 &&
        bytes[1] === 216 &&
        bytes.at(-2) === 255 &&
        bytes.at(-1) === 217
      );
    case 'image/png':
      return (
        bytes.length >= 45 &&
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        bytes.toString('ascii', 12, 16) === 'IHDR' &&
        bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND'
      );
    case 'image/webp':
      return (
        bytes.length >= 16 &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.readUInt32LE(4) + 8 === bytes.length &&
        bytes.toString('ascii', 8, 12) === 'WEBP'
      );
    case 'application/pdf':
      return bytes.length >= 12 && bytes.toString('ascii', 0, 5) === '%PDF-';
    default:
      return false;
  }
}

@Injectable()
export class ClaimEvidenceUseCase {
  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async prepare(
    claimId: string,
    identityId: string,
    files: readonly ClaimImageSpec[],
  ) {
    if (!files?.length || files.length > 5)
      throw new BadRequestException('Select one to five photos');
    const uploads = await Promise.all(
      files.map(async ({ contentType, sizeBytes }) => {
        const suffix = [...IMAGE_TYPES].find(
          ([, type]) => type === contentType,
        )?.[0];
        if (!suffix || !Number.isInteger(sizeBytes) || sizeBytes <= 0) {
          throw new BadRequestException('Expected a JPEG, PNG or WebP photo');
        }
        if (sizeBytes > MAX_PHOTO_BYTES)
          throw new PayloadTooLargeException('Photo exceeds 10 MB');
        const evidenceId = randomUUID() + '.' + suffix;
        const link = await this.stored(() =>
          this.storage.presignPut(
            this.staged(claimId, identityId, evidenceId),
            { contentType, contentLength: sizeBytes, expiresInSeconds: 600 },
          ),
        );
        return {
          evidenceId,
          uploadUrl: link.url,
          expiresAt: link.expiresAt.toISOString(),
          contentType,
        };
      }),
    );
    return { uploads };
  }

  async finalize(
    claimId: string,
    identityId: string,
    photoIds: readonly string[],
  ) {
    if (photoIds.length > 5 || new Set(photoIds).size !== photoIds.length) {
      throw new BadRequestException('Select up to five distinct photos');
    }
    return Promise.all(
      photoIds.map(async (evidenceId) => {
        const [id, suffix, extra] = evidenceId.split('.');
        const contentType = IMAGE_TYPES.get(suffix);
        if (!isUUID(id, '4') || !contentType || extra !== undefined)
          throw new BadRequestException('Invalid photo identifier');
        const bytes = await this.stored(() =>
          this.storage.getObject(
            this.staged(claimId, identityId, evidenceId),
            MAX_PHOTO_BYTES,
          ),
        );
        if (!bytes)
          throw new ConflictException('Photo was not uploaded for this claim');
        if (!matchesType(Buffer.from(bytes), contentType))
          throw new BadRequestException('Photo format does not match');
        const checksum = createHash('sha256').update(bytes).digest('hex');
        const key =
          'after-sales/claim-photos/' +
          claimId +
          '/' +
          evidenceId +
          '/' +
          checksum;
        await this.stored(() =>
          this.storage.putObject(key, bytes, checksum, contentType),
        );
        return {
          evidenceId,
          key,
          checksum,
          contentType,
          sizeBytes: bytes.byteLength,
        };
      }),
    );
  }

  async storePrivateDocument(
    scope: 'return' | 'settlement',
    resourceId: string,
    requestId: string,
    input: ClaimPrivateFile,
  ) {
    if (!isUUID(resourceId) || !isUUID(requestId))
      throw new BadRequestException('Invalid evidence resource');
    const bytes = Buffer.from(input.bytes ?? []);
    if (bytes.length > CLAIM_DOCUMENT_MAX_BYTES)
      throw new PayloadTooLargeException('Evidence exceeds 3 MB');
    if (!matchesType(bytes, input.contentType))
      throw new BadRequestException('Invalid evidence file');
    const checksum = createHash('sha256').update(bytes).digest('hex');
    const key = [
      'after-sales/documents',
      scope,
      resourceId,
      requestId,
      checksum,
    ].join('/');
    await this.stored(() =>
      this.storage.putObject(key, bytes, checksum, input.contentType),
    );
    return {
      key,
      checksum,
      contentType: input.contentType,
      sizeBytes: bytes.length,
    };
  }

  async viewClaimPhotos(
    photos: readonly {
      key: string;
      evidenceId: string;
      contentType: string;
      sizeBytes: number;
    }[],
  ) {
    return Promise.all(
      photos.map(async ({ key, evidenceId, contentType, sizeBytes }) => {
        const signed = await this.stored(() =>
          this.storage.presignGet(key, { contentType, expiresInSeconds: 300 }),
        );
        return { evidenceId, url: signed.url, contentType, sizeBytes };
      }),
    );
  }

  async downloadSettlement(
    transactionId: string,
    requestId: string,
    key: string,
    contentType: string,
  ) {
    if (
      !isUUID(transactionId) ||
      !isUUID(requestId) ||
      !key.startsWith(
        'after-sales/documents/settlement/' +
          transactionId +
          '/' +
          requestId +
          '/',
      )
    ) {
      throw new BadRequestException('Invalid settlement evidence scope');
    }
    const signed = await this.stored(() =>
      this.storage.presignGet(key, { contentType, expiresInSeconds: 300 }),
    );
    return { url: signed.url };
  }

  private staged(claimId: string, identityId: string, evidenceId: string) {
    return [
      'after-sales/claim-photo-staging',
      claimId,
      identityId,
      evidenceId,
    ].join('/');
  }

  private async stored<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error: unknown) {
      if (error instanceof ObjectTooLargeError)
        throw new PayloadTooLargeException(error.message);
      throw new ServiceUnavailableException(
        'Claim evidence storage is unavailable',
        { cause: error },
      );
    }
  }
}
