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
import type {
  CreateFinalQcEvidenceUploadsRequest,
  CreateFinalQcEvidenceUploadsResponse,
  FinalQcEvidenceView,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  ObjectTooLargeError,
  type ObjectStoragePort,
} from '../../../personalization/shared/object-storage/object-storage.port';

export const QC_EVIDENCE_MAX_BYTES = 10_000_000;
export const QC_EVIDENCE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
type ImageType = (typeof QC_EVIDENCE_TYPES)[number];
const READABLE_CONTENT_TYPES = new Map<string, ImageType>([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);
const UPLOAD_SUFFIX = new Map<ImageType, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export interface StoredQcEvidence {
  evidenceId: string;
  key: string;
  contentType: ImageType;
  sizeBytes: number;
  checksum: string;
}

function matchesImageType(type: ImageType, bytes: Uint8Array): boolean {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buffer.length < 16) return false;
  if (type === 'image/jpeg') {
    return (
      buffer[0] === 255 &&
      buffer[1] === 216 &&
      buffer[2] === 255 &&
      buffer.at(-2) === 255 &&
      buffer.at(-1) === 217
    );
  }
  if (type === 'image/png') {
    return (
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      buffer.length >= 45 &&
      buffer.toString('ascii', 12, 16) === 'IHDR' &&
      buffer.toString('ascii', buffer.length - 8, buffer.length - 4) === 'IEND'
    );
  }
  return (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP' &&
    buffer.readUInt32LE(4) + 8 === buffer.length &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16))
  );
}

function typeFromId(evidenceId: string): ImageType {
  const [id, suffix, extra] = evidenceId.split('.');
  const type = READABLE_CONTENT_TYPES.get(suffix);
  if (!isUUID(id, '4') || !type || extra !== undefined)
    throw new BadRequestException('Invalid QC evidence ID');
  return type;
}

export function readStoredQcEvidence(value: unknown): StoredQcEvidence[] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('evidence' in value) ||
    !Array.isArray(value.evidence)
  )
    return [];
  return value.evidence.filter((item: unknown): item is StoredQcEvidence => {
    if (
      !item ||
      typeof item !== 'object' ||
      !('key' in item) ||
      !('evidenceId' in item) ||
      !('contentType' in item) ||
      !('sizeBytes' in item) ||
      !('checksum' in item)
    )
      return false;
    return (
      typeof item.key === 'string' &&
      item.key.startsWith('production/qc-evidence/') &&
      typeof item.evidenceId === 'string' &&
      QC_EVIDENCE_TYPES.some((type) => type === item.contentType) &&
      typeof item.sizeBytes === 'number' &&
      typeof item.checksum === 'string'
    );
  });
}

@Injectable()
export class FinalQcEvidenceUseCase {
  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async prepare(
    attemptId: string,
    reviewerId: string,
    files: CreateFinalQcEvidenceUploadsRequest['files'],
  ): Promise<CreateFinalQcEvidenceUploadsResponse> {
    if (!files?.length || files.length > 5)
      throw new BadRequestException('Select one to five QC photos');
    const uploads: CreateFinalQcEvidenceUploadsResponse['uploads'] = [];
    for (const item of files) {
      const type = QC_EVIDENCE_TYPES.find(
        (allowed) => allowed === item.contentType,
      );
      if (!type || !Number.isInteger(item.sizeBytes) || item.sizeBytes <= 0) {
        throw new BadRequestException('QC photos must be JPEG, PNG or WebP');
      }
      if (item.sizeBytes > QC_EVIDENCE_MAX_BYTES)
        throw new PayloadTooLargeException('QC photo exceeds 10 MB');
      const evidenceId = randomUUID() + '.' + UPLOAD_SUFFIX.get(type);
      const signed = await this.withStorage(() =>
        this.storage.presignPut(
          this.staged(attemptId, reviewerId, evidenceId),
          {
            contentType: type,
            contentLength: item.sizeBytes,
            expiresInSeconds: 600,
          },
        ),
      );
      uploads.push({
        evidenceId,
        uploadUrl: signed.url,
        uploadHeaders: { 'Content-Type': type },
        expiresAt: signed.expiresAt.toISOString(),
      });
    }
    return { uploads };
  }

  async finalize(
    attemptId: string,
    reviewerId: string,
    evidenceIds: string[],
  ): Promise<StoredQcEvidence[]> {
    const evidence: StoredQcEvidence[] = [];
    const hashes = new Set<string>();
    for (const evidenceId of evidenceIds) {
      const contentType = typeFromId(evidenceId);
      const bytes = await this.withStorage(() =>
        this.storage.getObject(
          this.staged(attemptId, reviewerId, evidenceId),
          QC_EVIDENCE_MAX_BYTES,
        ),
      );
      if (!bytes)
        throw new ConflictException(
          'QC photo has not been uploaded for this attempt and reviewer',
        );
      if (!matchesImageType(contentType, bytes))
        throw new BadRequestException(
          'QC photo format does not match its upload',
        );
      const checksum = createHash('sha256').update(bytes).digest('hex');
      if (hashes.has(checksum))
        throw new BadRequestException('QC photos must be distinct');
      hashes.add(checksum);
      const key = [
        'production/qc-evidence',
        attemptId,
        reviewerId,
        evidenceId,
        checksum,
      ].join('/');
      await this.withStorage(() =>
        this.storage.putObject(key, bytes, checksum, contentType),
      );
      evidence.push({
        evidenceId,
        key,
        contentType,
        sizeBytes: bytes.byteLength,
        checksum,
      });
    }
    return evidence;
  }

  async view(
    evidence: readonly StoredQcEvidence[],
  ): Promise<FinalQcEvidenceView[]> {
    return Promise.all(
      evidence.map(async ({ evidenceId, key, contentType, sizeBytes }) => {
        const link = await this.withStorage(() =>
          this.storage.presignGet(key, { contentType, expiresInSeconds: 300 }),
        );
        return { evidenceId, contentType, sizeBytes, url: link.url };
      }),
    );
  }

  private staged(attemptId: string, reviewerId: string, evidenceId: string) {
    return [
      'production/qc-evidence-staging',
      attemptId,
      reviewerId,
      evidenceId,
    ].join('/');
  }

  private async withStorage<T>(access: () => Promise<T>): Promise<T> {
    try {
      return await access();
    } catch (cause) {
      if (cause instanceof ObjectTooLargeError)
        throw new PayloadTooLargeException('QC photo exceeds 10 MB', { cause });
      throw new ServiceUnavailableException('QC evidence storage unavailable', {
        cause,
      });
    }
  }
}
