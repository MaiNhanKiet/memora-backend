import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { ASSET_REASONS } from '@app/contracts';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import type {
  SourceFiles,
  UploadedFile,
} from '../application/source-files.port';

const FIND_TIMEOUT_MS = 4000;

@Injectable()
export class ExperienceSourceFilesAdapter implements SourceFiles {
  private readonly logger = new Logger(ExperienceSourceFilesAdapter.name);

  constructor(private readonly files: AssetFiles) {}

  find(assetId: string): Promise<UploadedFile | undefined> {
    return this.sure(async () => {
      const found = await this.files.resolve([assetId], {
        verifyStored: true,
        timeoutMs: FIND_TIMEOUT_MS,
      });
      const file = found.get(assetId);
      return (
        file && {
          assetType: file.assetType,
          uploadedByUserId: file.uploadedByUserId,
          isStored: file.stored ?? false,
        }
      );
    });
  }

  delete(assetIds: readonly string[]): Promise<void> {
    return this.sure(() => this.files.delete(assetIds));
  }

  private async sure<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      this.logger.error(`Experience did not answer (${codeOf(error)})`);
      // An `RpcException`, because `GrpcExceptionFilter` drops the message of an HTTP 5xx.
      throw new RpcException({
        code: GrpcStatus.UNAVAILABLE,
        message: ASSET_REASONS.STORAGE_UNAVAILABLE,
      });
    }
  }
}
