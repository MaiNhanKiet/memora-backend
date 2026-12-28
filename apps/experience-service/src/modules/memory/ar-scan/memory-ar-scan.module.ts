import { Module } from '@nestjs/common';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { MemoryCardsModule } from '../cards/memory-cards.module';
import { MemoryContentsModule } from '../contents/memory-contents.module';
import { MemoryPinUnlockModule } from '../shared/pin-unlock/memory-pin-unlock.module';
import { MemoryTemplatesModule } from '../templates/memory-templates.module';
import { AR_FRAME_MATCHER } from './application/ar-frame-matcher.port';
import { RING_DISPLAY_READER } from './application/ring-display-reader.port';
import { OperationsRingDisplayReader } from './infrastructure/operations-ring-display.adapter';
import {
  ArScanCardAccessUseCase,
  ScanMemoryArUseCase,
} from './application/ar-scan.use-cases';
import { OperationsArFrameMatcher } from './infrastructure/operations-ar-frame-matcher.adapter';
import { MemoryArScanGrpcController } from './presentation/memory-ar-scan.grpc.controller';

/** AR scan (2026-12-11): public ring scan with a PIN-protected scan session. */
@Module({
  imports: [
    OperationsGrpcModule,
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryPinUnlockModule,
    MemoryTemplatesModule,
  ],
  controllers: [MemoryArScanGrpcController],
  providers: [
    ScanMemoryArUseCase,
    ArScanCardAccessUseCase,
    { provide: AR_FRAME_MATCHER, useClass: OperationsArFrameMatcher },
    { provide: RING_DISPLAY_READER, useClass: OperationsRingDisplayReader },
  ],
})
export class MemoryArScanModule {}
