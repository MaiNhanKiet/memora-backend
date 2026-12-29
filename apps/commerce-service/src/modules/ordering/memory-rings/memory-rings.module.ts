import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ProcessingWorker } from '../../shared/processing-worker/processing-worker';
import { MatchRingUseCase } from './application/match-ring.use-case';
import { MEMORY_RING_READER } from './application/memory-ring.reader';
import { SCAN_PICTURES } from './application/scan-pictures.port';
import { ScanTargets } from './application/scan-targets';
import { PrismaMemoryRingReader } from './infrastructure/prisma-memory-ring.reader';
import { RingMemoriesTimer } from './infrastructure/ring-memories.timer';
import { S3ScanPictures } from './infrastructure/s3-scan-pictures';
import { MemoryRingGrpcController } from './presentation/memory-ring.grpc.controller';

/** What Experience asks about the rings of its memories, and what it has to know about them. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [MemoryRingGrpcController],
  providers: [
    MatchRingUseCase,
    ScanTargets,
    ProcessingWorker,
    RingMemoriesTimer,
    { provide: MEMORY_RING_READER, useClass: PrismaMemoryRingReader },
    { provide: SCAN_PICTURES, useClass: S3ScanPictures },
  ],
})
export class MemoryRingsModule {}
