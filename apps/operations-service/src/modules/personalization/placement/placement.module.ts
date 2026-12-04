import { Module } from '@nestjs/common';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import { SourceProcessingModule } from '../shared/source-processing/source-processing.module';
import {
  ApproveDesignUseCase,
  SubmitDesignForReviewUseCase,
} from './application/design-approval.use-cases';
import {
  DecideDesignReviewUseCase,
  DesignReviewSupport,
  GetDesignReviewUseCase,
  ListDesignReviewsUseCase,
} from './application/design-review.use-cases';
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
  imports: [OrderContextModule, SourceProcessingModule],
  controllers: [PlacementGrpcController, DesignReviewGrpcController],
  providers: [
    PlacementSupport,
    RingWavecodeService,
    GetPlacementUseCase,
    ValidatePlacementUseCase,
    SavePlacementUseCase,
    ApproveDesignUseCase,
    SubmitDesignForReviewUseCase,
    DesignReviewSupport,
    ListDesignReviewsUseCase,
    GetDesignReviewUseCase,
    DecideDesignReviewUseCase,
    { provide: PLACEMENT_REPOSITORY, useClass: PrismaPlacementRepository },
  ],
})
export class PlacementModule {}
