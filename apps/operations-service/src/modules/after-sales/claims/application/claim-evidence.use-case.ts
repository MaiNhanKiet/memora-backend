import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_EVIDENCE_MAX_BYTES,
  type ClaimPrivateFile,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  ObjectTooLargeError,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';

export const CLAIM_DOCUMENT_MAX_BYTES = 3_000_000;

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

  async sealUploadedPhoto(
    claimId: string,
    uploadId: string,
    stagedKey: string,
    contentType: string,
  ) {
    const bytes = await this.stored(() =>
      this.storage.getObject(stagedKey, CLAIM_EVIDENCE_MAX_BYTES),
    );
    if (!bytes) throw new ConflictException('UPLOAD_MISSING');
    if (!matchesType(Buffer.from(bytes), contentType))
      throw new BadRequestException('UPLOAD_INVALID');
    const checksum = createHash('sha256').update(bytes).digest('hex');
    const key = ['after-sales/claim-photos', claimId, uploadId, checksum].join(
      '/',
    );
    await this.stored(() =>
      this.storage.putObject(key, bytes, checksum, contentType),
    );
    return { uploadId, key, contentType };
  }

  async storePrivateDocument(
    scope: 'settlement',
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

  async downloadStoneConsent(
    claimId: string,
    key: string,
    contentType: string,
  ) {
    // The consent is a verified staff upload, sealed under the claim photo scope.
    if (!key.startsWith(`after-sales/claim-photos/${claimId}/`))
      throw new BadRequestException('Invalid replacement consent scope');
    const signed = await this.stored(() =>
      this.storage.presignGet(key, { contentType, expiresInSeconds: 300 }),
    );
    return signed.url;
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
