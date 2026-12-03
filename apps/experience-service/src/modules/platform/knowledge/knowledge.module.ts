import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { ActivateKnowledgeDocumentUseCase } from './application/activate-knowledge-document.use-case';
import { CreateKnowledgeDocumentUseCase } from './application/create-knowledge-document.use-case';
import { DeactivateKnowledgeDocumentUseCase } from './application/deactivate-knowledge-document.use-case';
import { GetKnowledgeDocumentUseCase } from './application/get-knowledge-document.use-case';
import { InitiateKnowledgeUploadUseCase } from './application/initiate-knowledge-upload.use-case';
import {
  DEFAULT_KNOWLEDGE_CONFIG_TTLS,
  KNOWLEDGE_CONFIG,
  type KnowledgeConfig,
} from './application/knowledge.config';
import { KNOWLEDGE_DOCUMENT_REPOSITORY } from './application/knowledge-document.repository';
import {
  KNOWLEDGE_INDEX_QUEUE_PORT,
  type KnowledgeIndexQueuePort,
} from './application/knowledge-index-queue.port';
import { KnowledgeJobDispatcher } from './application/knowledge-job-dispatcher';
import {
  KNOWLEDGE_OBJECT_STORAGE_PORT,
  type KnowledgeObjectStoragePort,
} from './application/knowledge-object-storage.port';
import {
  LIGHTRAG_DOCUMENTS_PORT,
  type LightragDocumentsPort,
} from './application/lightrag-documents.port';
import { ListKnowledgeDocumentsUseCase } from './application/list-knowledge-documents.use-case';
import { ProcessKnowledgeIndexJobUseCase } from './application/process-knowledge-index-job.use-case';
import { ReindexKnowledgeDocumentUseCase } from './application/reindex-knowledge-document.use-case';
import {
  BullMqKnowledgeIndexQueue,
  UnconfiguredKnowledgeIndexQueue,
} from './infrastructure/bullmq-knowledge-index.queue';
import { HttpLightragDocumentsAdapter } from './infrastructure/http-lightrag-documents.adapter';
import { KnowledgeIndexingWorker } from './infrastructure/knowledge-indexing.worker';
import { PrismaKnowledgeDocumentRepository } from './infrastructure/prisma-knowledge-document.repository';
import { S3KnowledgeObjectStorageAdapter } from './infrastructure/s3-knowledge-object-storage.adapter';
import { UnconfiguredKnowledgeObjectStorageAdapter } from './infrastructure/unconfigured-knowledge-object-storage.adapter';
import { UnconfiguredLightragDocumentsAdapter } from './infrastructure/unconfigured-lightrag-documents.adapter';
import { KnowledgeGrpcController } from './presentation/knowledge.grpc.controller';

/**
 * Consultation knowledge documents (F-11, KNOW-001..007) and the indexing queue (KNOW-INT).
 * Everything here is optional configuration: without EXPERIENCE_KNOWLEDGE_* / QUEUE_REDIS_* /
 * EXPERIENCE_LIGHTRAG_* the service still boots and the knowledge APIs answer 503.
 */
@Module({
  imports: [PrismaModule],
  controllers: [KnowledgeGrpcController],
  providers: [
    InitiateKnowledgeUploadUseCase,
    CreateKnowledgeDocumentUseCase,
    ListKnowledgeDocumentsUseCase,
    GetKnowledgeDocumentUseCase,
    ActivateKnowledgeDocumentUseCase,
    DeactivateKnowledgeDocumentUseCase,
    ReindexKnowledgeDocumentUseCase,
    ProcessKnowledgeIndexJobUseCase,
    KnowledgeJobDispatcher,
    KnowledgeIndexingWorker,
    {
      provide: KNOWLEDGE_DOCUMENT_REPOSITORY,
      useClass: PrismaKnowledgeDocumentRepository,
    },
    {
      provide: KNOWLEDGE_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): KnowledgeConfig => {
        const uploadTokenSecret = config.get<string>(
          'experience.knowledgeUploadTokenSecret',
        );
        if (uploadTokenSecret === undefined) {
          new Logger('Knowledge').warn(
            'EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET is not set: knowledge uploads will answer 503',
          );
        }
        return { uploadTokenSecret, ...DEFAULT_KNOWLEDGE_CONFIG_TTLS };
      },
    },
    {
      provide: KNOWLEDGE_OBJECT_STORAGE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): KnowledgeObjectStoragePort => {
        const endpoint = config.get<string>('experience.knowledgeS3Endpoint');
        const accessKeyId = config.get<string>(
          'experience.knowledgeS3AccessKeyId',
        );
        const secretAccessKey = config.get<string>(
          'experience.knowledgeS3SecretAccessKey',
        );
        if (
          endpoint === undefined ||
          accessKeyId === undefined ||
          secretAccessKey === undefined
        ) {
          new Logger('Knowledge').warn(
            'EXPERIENCE_KNOWLEDGE_S3_* is not fully set: knowledge uploads and downloads will answer 503',
          );
          return new UnconfiguredKnowledgeObjectStorageAdapter();
        }
        const publicEndpoint = config.get<string>(
          'experience.knowledgeS3PublicEndpoint',
        );
        return new S3KnowledgeObjectStorageAdapter({
          endpoint,
          ...(publicEndpoint === undefined ? {} : { publicEndpoint }),
          region: config.getOrThrow<string>('experience.knowledgeS3Region'),
          bucket: config.getOrThrow<string>('experience.knowledgeS3Bucket'),
          accessKeyId,
          secretAccessKey,
        });
      },
    },
    {
      provide: KNOWLEDGE_INDEX_QUEUE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): KnowledgeIndexQueuePort => {
        const queueRedis = config.get<QueueRedisEnv>(
          'experience.knowledgeQueue',
        );
        if (queueRedis === undefined) {
          new Logger('Knowledge').warn(
            'QUEUE_REDIS_* is not set: knowledge activation and re-index will answer 503',
          );
          return new UnconfiguredKnowledgeIndexQueue();
        }
        return new BullMqKnowledgeIndexQueue(queueRedis);
      },
    },
    {
      provide: LIGHTRAG_DOCUMENTS_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): LightragDocumentsPort => {
        const baseUrl = config.get<string>('experience.lightragUrl');
        const secret = config.get<string>('experience.lightragSecret');
        if (baseUrl === undefined || secret === undefined) {
          new Logger('Knowledge').warn(
            'EXPERIENCE_LIGHTRAG_* is not fully set: indexing jobs will fail as LIGHTRAG_UNAVAILABLE',
          );
          return new UnconfiguredLightragDocumentsAdapter();
        }
        return new HttpLightragDocumentsAdapter({
          baseUrl: baseUrl.replace(/\/+$/, ''),
          secret,
          indexTimeoutMs: config.getOrThrow<number>(
            'experience.lightragIndexTimeoutMs',
          ),
        });
      },
    },
  ],
})
export class KnowledgeModule {}
