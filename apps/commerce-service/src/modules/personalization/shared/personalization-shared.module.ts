import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ProcessingWorker } from '../../shared/processing-worker/processing-worker';
import { EngravingNotices } from './application/engraving-notices';
import { PrintArtworks } from './application/print-artworks';
import { PRINT_FILES } from './application/print-files.port';
import { PRINT_WORKER } from './application/print-worker.port';
import { ExperiencePrintFiles } from './infrastructure/experience-print-files';
import { ProcessingWorkerPrintsAdapter } from './infrastructure/processing-worker-prints.adapter';

/** What taking a print and choosing one have in common. */
@Module({
  imports: [ExperienceGrpcModule],
  providers: [
    ProcessingWorker,
    PrintArtworks,
    EngravingNotices,
    { provide: PRINT_FILES, useClass: ExperiencePrintFiles },
    { provide: PRINT_WORKER, useClass: ProcessingWorkerPrintsAdapter },
  ],
  exports: [
    ExperienceGrpcModule,
    PrintArtworks,
    EngravingNotices,
    PRINT_FILES,
    PRINT_WORKER,
  ],
})
export class PersonalizationSharedModule {}
