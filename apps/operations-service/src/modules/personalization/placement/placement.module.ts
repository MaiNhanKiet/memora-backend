import { Module } from '@nestjs/common';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import {
  ApproveDesignUseCase,
  SubmitDesignForReviewUseCase,
} from './application/design-approval.use-cases';
import { PlacementSupport } from './application/placement-support';
import { PLACEMENT_REPOSITORY } from './application/placement.repository';
import {
  GetPlacementUseCase,
  SavePlacementUseCase,
  ValidatePlacementUseCase,
} from './application/placement.use-cases';
import { PrismaPlacementRepository } from './infrastructure/prisma-placement.repository';
import { PlacementGrpcController } from './presentation/placement.grpc.controller';

@Module({
  imports: [OrderContextModule],
  controllers: [PlacementGrpcController],
  providers: [
    PlacementSupport,
    GetPlacementUseCase,
    ValidatePlacementUseCase,
    SavePlacementUseCase,
    ApproveDesignUseCase,
    SubmitDesignForReviewUseCase,
    { provide: PLACEMENT_REPOSITORY, useClass: PrismaPlacementRepository },
  ],
})
export class PlacementModule {}
