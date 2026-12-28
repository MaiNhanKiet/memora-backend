import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiBlanksConfig, QueueRedisEnv } from '@app/config';
import { FailSafeQueueProducer } from '@app/queue';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { AssetFiles } from '../../shared/experience-grpc/asset-files';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { STUDIO_CATALOG } from '../shared/application/studio-catalog.port';
import { PrismaStudioCatalogReader } from '../shared/infrastructure/prisma-studio-catalog.reader';
import { AI_BLANKS, type AiBlanks } from './application/ai-blanks.port';
import { BLANK_DESIGNS } from './application/blank-designs.port';
import { BlankGenerationUseCases } from './application/blank-generation.use-cases';
import {
  BLANK_GENERATIONS,
  SHAPE_TALKS,
} from './application/blank-stores.port';
import { RunBlankAttemptUseCase } from './application/run-blank-attempt.use-case';
import { SelectBlankVersionUseCase } from './application/select-blank-version.use-case';
import { ShapeTalkUseCases } from './application/shape-talk.use-cases';
import { BlankWorker } from './infrastructure/blank.worker';
import {
  BLANK_QUEUE,
  BullmqBlankQueue,
} from './infrastructure/bullmq-blank-queue';
import { ExperienceBlankFiles } from './infrastructure/experience-blank-files';
import { HttpShapeAnalyzer } from './infrastructure/http-shape-analyzer';
import { MeshyBlankMaker } from './infrastructure/meshy-blank-maker';
import { PrismaBlankDesigns } from './infrastructure/prisma-blank-designs';
import { RedisBlankGenerations } from './infrastructure/redis-blank-generations';
import { RedisShapeTalks } from './infrastructure/redis-shape-talks';
import { BlankGrpcController } from './presentation/blank.grpc.controller';

function aiBlanks(
  config: ConfigService,
  files: AssetFiles,
): AiBlanks | undefined {
  const ai = config.get<AiBlanksConfig>('commerce.aiBlanks');
  if (!ai) return undefined;
  return {
    analyzer: new HttpShapeAnalyzer(ai.lightragUrl, ai.lightragSecret),
    maker: new MeshyBlankMaker(ai),
    files: new ExperienceBlankFiles(files, new URL(ai.meshyBaseUrl).host),
    queue: new BullmqBlankQueue(
      new FailSafeQueueProducer(
        BLANK_QUEUE,
        config.getOrThrow<QueueRedisEnv>('queueRedis'),
      ),
    ),
  };
}

/** The blank of a Custom ring made by AI: the talk about its shape, the generation, its versions. */
@Module({
  imports: [ExperienceGrpcModule, RedisModule],
  controllers: [BlankGrpcController],
  providers: [
    ShapeTalkUseCases,
    BlankGenerationUseCases,
    RunBlankAttemptUseCase,
    SelectBlankVersionUseCase,
    BlankWorker,
    {
      provide: AI_BLANKS,
      inject: [ConfigService, AssetFiles],
      useFactory: aiBlanks,
    },
    { provide: BLANK_DESIGNS, useClass: PrismaBlankDesigns },
    { provide: SHAPE_TALKS, useClass: RedisShapeTalks },
    { provide: BLANK_GENERATIONS, useClass: RedisBlankGenerations },
    { provide: STUDIO_CATALOG, useClass: PrismaStudioCatalogReader },
  ],
})
export class BlanksModule {}
