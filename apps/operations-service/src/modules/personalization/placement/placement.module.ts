import { Module } from '@nestjs/common';
import { ObjectStorageModule } from '../shared/object-storage/object-storage.module';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import { SourceProcessingModule } from '../shared/source-processing/source-processing.module';
import {
  ApproveDesignUseCase,
  SubmitDesignForReviewUseCase,
} from './application/design-approval.use-cases';
import {
  CheckDesignReviewArUseCase,
  DecideDesignReviewUseCase,
  DesignReviewSupport,
  GetDesignReviewUseCase,
  ListDesignReviewsUseCase,
  ScanDesignReviewArUseCase,
  StartDesignReviewUseCase,
} from './application/design-review.use-cases';
import { ENGRAVING_ASSET_PORT } from './application/engraving-asset.port';
import { ArCheckService } from './application/ar-check.service';
import { EngravingAssetService } from './application/engraving-asset.service';
import { PlacementPreviewService } from './application/placement-preview.service';
import { PlacementSupport } from './application/placement-support';
import { RingWavecodeService } from './application/ring-wavecode.service';
import { PLACEMENT_REPOSITORY } from './application/placement.repository';
import {
  GetPlacementUseCase,
  SavePlacementUseCase,
  ValidatePlacementUseCase,
} from './application/placement.use-cases';
import { PrismaPlacementRepository } from './infrastructure/prisma-placement.repository';
import { DesignReviewGrpcController } from './presentation/design-review.grpc.controller';
import { PlacementGrpcController } from './presentation/placement.grpc.controller';

@Module({
  imports: [OrderContextModule, SourceProcessingModule, ObjectStorageModule],
  controllers: [PlacementGrpcController, DesignReviewGrpcController],
  providers: [
    PlacementSupport,
    PlacementPreviewService,
    RingWavecodeService,
    ArCheckService,
    GetPlacementUseCase,
    ValidatePlacementUseCase,
    SavePlacementUseCase,
    ApproveDesignUseCase,
    SubmitDesignForReviewUseCase,
    DesignReviewSupport,
    ListDesignReviewsUseCase,
    GetDesignReviewUseCase,
    CheckDesignReviewArUseCase,
    ScanDesignReviewArUseCase,
    DecideDesignReviewUseCase,
    StartDesignReviewUseCase,
    { provide: PLACEMENT_REPOSITORY, useClass: PrismaPlacementRepository },
    EngravingAssetService,
    { provide: ENGRAVING_ASSET_PORT, useExisting: EngravingAssetService },
  ],
  exports: [ENGRAVING_ASSET_PORT, PLACEMENT_REPOSITORY],
})
export class PlacementModule {}
