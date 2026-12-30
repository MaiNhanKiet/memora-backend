import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { FailSafeQueueProducer } from '@app/queue';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { AssetsModule } from '../assets/assets.module';
import { KNOWLEDGE_DOCUMENT_REPOSITORY } from './application/knowledge-document.repository';
import { KnowledgeDocumentsUseCases } from './application/knowledge-documents.use-cases';
import {
  KNOWLEDGE_QUEUE,
  type KnowledgeQueue,
} from './application/knowledge-queue.port';
import {
  LIGHTRAG_DOCUMENTS_PORT,
  type LightragDocumentsPort,
} from './application/lightrag-documents.port';
import { UpdateKnowledgeIndexUseCase } from './application/update-knowledge-index.use-case';
import { HttpLightragDocumentsAdapter } from './infrastructure/http-lightrag-documents.adapter';
import { KnowledgeIndexingWorker } from './infrastructure/knowledge-indexing.worker';
import {
  BullMqKnowledgeQueue,
  KNOWLEDGE_QUEUE_NAME,
  UnconfiguredKnowledgeQueue,
} from './infrastructure/knowledge-queue';
import { KnowledgeSweep } from './infrastructure/knowledge-sweep';
import { PrismaKnowledgeDocumentRepository } from './infrastructure/prisma-knowledge-document.repository';
import { UnconfiguredLightragDocumentsAdapter } from './infrastructure/unconfigured-lightrag-documents.adapter';
import { KnowledgeGrpcController } from './presentation/knowledge.grpc.controller';

function createQueue(config: ConfigService): KnowledgeQueue {
  const queueRedis = config.get<QueueRedisEnv>('experience.knowledgeQueue');
  if (queueRedis === undefined) {
    new Logger('Knowledge').warn(
      'QUEUE_REDIS_* is not set: adding, activating and re-indexing a document answer 503',
    );
    return new UnconfiguredKnowledgeQueue();
  }
  return new BullMqKnowledgeQueue(
    new FailSafeQueueProducer(KNOWLEDGE_QUEUE_NAME, queueRedis),
  );
}

function createLightrag(config: ConfigService): LightragDocumentsPort {
  const baseUrl = config.get<string>('experience.lightragUrl');
  const secret = config.get<string>('experience.lightragSecret');
  if (baseUrl === undefined || secret === undefined) {
    new Logger('Knowledge').warn(
      'EXPERIENCE_LIGHTRAG_* is not fully set: indexing will fail as LIGHTRAG_UNAVAILABLE',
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
}

/** `platform.knowledge`: the documents of the advice chat and their way into the index. */
@Module({
  imports: [PrismaModule, AssetsModule],
  controllers: [KnowledgeGrpcController],
  providers: [
    KnowledgeDocumentsUseCases,
    UpdateKnowledgeIndexUseCase,
    KnowledgeIndexingWorker,
    KnowledgeSweep,
    {
      provide: KNOWLEDGE_DOCUMENT_REPOSITORY,
      useClass: PrismaKnowledgeDocumentRepository,
    },
    {
      provide: KNOWLEDGE_QUEUE,
      inject: [ConfigService],
      useFactory: createQueue,
    },
    {
      provide: LIGHTRAG_DOCUMENTS_PORT,
      inject: [ConfigService],
      useFactory: createLightrag,
    },
  ],
})
export class KnowledgeModule {}
