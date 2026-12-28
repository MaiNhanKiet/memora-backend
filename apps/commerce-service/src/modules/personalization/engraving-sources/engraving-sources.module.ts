import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CurrentPolicies } from '@app/contracts';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { CURRENT_POLICIES } from './application/current-policies';
import { ENGRAVING_SOURCE_REPOSITORY } from './application/engraving-source.repository';
import { EngravingSourceUseCases } from './application/engraving-source.use-cases';
import { SOURCE_FILES } from './application/source-files.port';
import { WAVE_STYLES } from './application/wave-styles.port';
import { WaveStylesUseCase } from './application/wave-styles.use-case';
import { ExperienceSourceFilesAdapter } from './infrastructure/experience-source-files.adapter';
import { PrismaEngravingSourceRepository } from './infrastructure/prisma-engraving-source.repository';
import { ProcessingWorkerWaveStylesAdapter } from './infrastructure/processing-worker-wave-styles.adapter';
import { EngravingGrpcController } from './presentation/engraving.grpc.controller';

/** The recordings a customer may engrave, with their consent. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [EngravingGrpcController],
  providers: [
    EngravingSourceUseCases,
    WaveStylesUseCase,
    {
      provide: CURRENT_POLICIES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): CurrentPolicies => ({
        consentPolicyVersion: config.getOrThrow(
          'commerce.consentPolicyVersion',
        ),
        privacyNoticeVersion: config.getOrThrow(
          'commerce.privacyNoticeVersion',
        ),
      }),
    },
    {
      provide: ENGRAVING_SOURCE_REPOSITORY,
      useClass: PrismaEngravingSourceRepository,
    },
    { provide: SOURCE_FILES, useClass: ExperienceSourceFilesAdapter },
    { provide: WAVE_STYLES, useClass: ProcessingWorkerWaveStylesAdapter },
  ],
})
export class EngravingSourcesModule {}
