import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CurrentPolicies } from '@app/contracts';
import { SoundWaves } from '../../shared/engraving-sources/sound-waves';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ProcessingWorker } from '../../shared/processing-worker/processing-worker';
import { CURRENT_POLICIES } from './application/current-policies';
import { ENGRAVING_SOURCE_REPOSITORY } from './application/engraving-source.repository';
import { EngravingSourceUseCases } from './application/engraving-source.use-cases';
import { PRINT_FRAMES } from './application/print-frames.port';
import { PrintFramesUseCase } from './application/print-frames.use-case';
import { RECORDING_CLEANER } from './application/recording-cleaner.port';
import { SOURCE_FILES } from './application/source-files.port';
import { WAVE_STYLES } from './application/wave-styles.port';
import { WaveStylesUseCase } from './application/wave-styles.use-case';
import { ExperienceSourceFilesAdapter } from './infrastructure/experience-source-files.adapter';
import { PrismaEngravingSourceRepository } from './infrastructure/prisma-engraving-source.repository';
import { ProcessingWorkerPrintFramesAdapter } from './infrastructure/processing-worker-print-frames.adapter';
import { ProcessingWorkerRecordingCleanerAdapter } from './infrastructure/processing-worker-recording-cleaner.adapter';
import { ProcessingWorkerWaveStylesAdapter } from './infrastructure/processing-worker-wave-styles.adapter';
import { EngravingGrpcController } from './presentation/engraving.grpc.controller';

/** The recordings a customer may engrave, with their consent. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [EngravingGrpcController],
  providers: [
    EngravingSourceUseCases,
    WaveStylesUseCase,
    PrintFramesUseCase,
    SoundWaves,
    ProcessingWorker,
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
    {
      provide: RECORDING_CLEANER,
      useClass: ProcessingWorkerRecordingCleanerAdapter,
    },
    { provide: WAVE_STYLES, useClass: ProcessingWorkerWaveStylesAdapter },
    { provide: PRINT_FRAMES, useClass: ProcessingWorkerPrintFramesAdapter },
  ],
})
export class EngravingSourcesModule {}
