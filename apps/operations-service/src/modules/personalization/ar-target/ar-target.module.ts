import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { PlacementModule } from '../placement/placement.module';
import { ObjectStorageModule } from '../shared/object-storage/object-storage.module';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import { SourceProcessingModule } from '../shared/source-processing/source-processing.module';
import { GetArTargetUrlsUseCase } from './application/get-ar-target-urls.use-case';
import { GetSignatureArtworkUrlUseCase } from './application/get-signature-artwork-url.use-case';
import { MatchArFrameUseCase } from './application/match-ar-frame.use-case';
import { GetRingDisplayUseCase } from './application/get-ring-display.use-case';
import { SIGNATURE_ARTWORK_READER } from './application/signature-artwork.port';
import { PrismaSignatureArtworkReader } from './infrastructure/prisma-signature-artwork.reader';
import {
  CARD_AR_TARGET_PORT,
  RING_AR_TARGET_PORT,
} from './application/ring-ar-target.port';
import { RingArTargetService } from './application/ring-ar-target.service';
import { ExperienceCardArTargetAdapter } from './infrastructure/experience-card-ar-target.adapter';
import { ArTargetGrpcController } from './presentation/ar-target.grpc.controller';

/** AR target of a ring item (A6) and the signed URLs Experience hands to the WebAR scanner (A7). */
@Module({
  imports: [
    ExperienceGrpcModule,
    OrderMilestonesModule,
    ObjectStorageModule,
    OrderContextModule,
    PlacementModule,
    SourceProcessingModule,
  ],
  controllers: [ArTargetGrpcController],
  providers: [
    GetArTargetUrlsUseCase,
    GetSignatureArtworkUrlUseCase,
    MatchArFrameUseCase,
    GetRingDisplayUseCase,
    PrismaSignatureArtworkReader,
    {
      provide: SIGNATURE_ARTWORK_READER,
      useExisting: PrismaSignatureArtworkReader,
    },
    RingArTargetService,
    { provide: RING_AR_TARGET_PORT, useExisting: RingArTargetService },
    ExperienceCardArTargetAdapter,
    {
      provide: CARD_AR_TARGET_PORT,
      useExisting: ExperienceCardArTargetAdapter,
    },
  ],
  exports: [RING_AR_TARGET_PORT],
})
export class ArTargetModule {}
