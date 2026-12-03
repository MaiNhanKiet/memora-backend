import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  InitiateKnowledgeUploadRequest,
  InitiateKnowledgeUploadResponse,
} from '@app/contracts';
import { knowledgeObjectKey } from '../domain/knowledge-document';
import { signKnowledgeUploadToken } from '../domain/knowledge-upload-token';
import { KNOWLEDGE_CONFIG, type KnowledgeConfig } from './knowledge.config';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';
import {
  requireContentType,
  requireFileName,
  requireSizeBytes,
} from './knowledge.validation';
import {
  KNOWLEDGE_OBJECT_STORAGE_PORT,
  type KnowledgeObjectStoragePort,
  type PresignedUrl,
} from './knowledge-object-storage.port';

/**
 * KNOW-001. Signing is local: no row is written, the pending upload is carried by the signed
 * upload token (D-AI-06). The presigned URL is a credential: returned once, never logged.
 */
@Injectable()
export class InitiateKnowledgeUploadUseCase {
  private readonly logger = new Logger(InitiateKnowledgeUploadUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_OBJECT_STORAGE_PORT)
    private readonly storage: KnowledgeObjectStoragePort,
    @Inject(KNOWLEDGE_CONFIG) private readonly config: KnowledgeConfig,
  ) {}

  async execute(
    request: InitiateKnowledgeUploadRequest,
  ): Promise<InitiateKnowledgeUploadResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    requireFileName(request.fileName);
    const contentType = requireContentType(request.contentType);
    const sizeBytes = requireSizeBytes(request.sizeBytes);
    const secret = this.config.uploadTokenSecret;
    if (secret === undefined) {
      throw knowledgeErrors.unavailable(KnowledgeReason.NOT_CONFIGURED);
    }

    const objectKey = knowledgeObjectKey(randomUUID(), contentType);
    let presigned: PresignedUrl;
    try {
      presigned = await this.storage.presignPut(objectKey, {
        expiresInSeconds: this.config.uploadUrlTtlSeconds,
        contentType,
        contentLength: sizeBytes,
      });
    } catch (error: unknown) {
      this.logger.error(`Presign failed: ${describe(error)}`);
      throw knowledgeErrors.unavailable(KnowledgeReason.STORAGE_UNAVAILABLE);
    }

    const uploadId = signKnowledgeUploadToken(
      {
        objectKey,
        contentType,
        sizeBytes,
        uploaderUserId: actor.userId,
        expiresAt:
          Math.floor(Date.now() / 1000) + this.config.uploadTokenTtlSeconds,
      },
      secret,
    );
    return {
      uploadId,
      uploadUrl: presigned.url,
      headers: { 'Content-Type': contentType },
      expiresAt: presigned.expiresAt.toISOString(),
      objectKey,
    };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
