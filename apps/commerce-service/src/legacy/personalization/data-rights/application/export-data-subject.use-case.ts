import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  DataSubjectExportFile,
  ExportDataSubjectRequest,
  OperationsDataSubjectExport,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import { DATA_SUBJECT_FILE_URL_TTL_SECONDS } from '../data-rights.constants';
import { keyExtension } from '../domain/personalization-erasure';
import {
  PERSONALIZATION_DATA_RIGHTS_REPOSITORY,
  type PersonalizationDataRightsRepository,
} from './personalization-data-rights.repository';

/**
 * DATA-01 EXPORT_DATA, Operations part (system RPC for the Experience data-rights job): consents,
 * personalization sources, capture sessions and claims of the customer as JSON (no object keys or
 * checksums), plus short-lived read URLs of the original fingerprint images and audio files that
 * are still stored. Read-only. The URLs are credentials: never log them.
 */
@Injectable()
export class ExportDataSubjectUseCase {
  constructor(
    @Inject(PERSONALIZATION_DATA_RIGHTS_REPOSITORY)
    private readonly repository: PersonalizationDataRightsRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    request: ExportDataSubjectRequest,
    now: Date = new Date(),
  ): Promise<OperationsDataSubjectExport> {
    if (!isUUID(request.customerIdentityId))
      throw new BadRequestException('A valid customer identity is required');
    const customerIdentityId = request.customerIdentityId.toLowerCase();
    const data = await this.repository.readExport(customerIdentityId);

    const files: DataSubjectExportFile[] = [];
    const seen = new Set<string>();
    for (const ref of data.files) {
      if (seen.has(ref.key)) continue;
      seen.add(ref.key);
      const head = await this.storage.headObject(ref.key);
      if (head === undefined) continue;
      const contentType = head.contentType ?? 'application/octet-stream';
      const signed = await this.storage.presignGet(ref.key, {
        expiresInSeconds: DATA_SUBJECT_FILE_URL_TTL_SECONDS,
        contentType,
      });
      files.push({
        path: `${ref.path}.${keyExtension(ref.key)}`,
        downloadUrl: signed.url,
        contentType,
        sizeBytes: head.contentLength ?? 0,
      });
    }
    return {
      dataJson: JSON.stringify({
        generatedAt: now.toISOString(),
        customerIdentityId,
        ...data.document,
      }),
      files,
      filesExpireAt: new Date(
        now.getTime() + DATA_SUBJECT_FILE_URL_TTL_SECONDS * 1000,
      ).toISOString(),
    };
  }
}
