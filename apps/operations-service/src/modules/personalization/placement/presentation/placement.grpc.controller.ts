import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME,
  type ApproveDesignRequest,
  type DesignPlacementServiceHandler,
  type DesignTransitionResponse,
  type GetPlacementRequest,
  type PlacementView,
  type SavePlacementRequest,
  type SubmitDesignForReviewRequest,
  type ValidatePlacementRequest,
  type ValidatePlacementResponse,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import {
  ApproveDesignUseCase,
  SubmitDesignForReviewUseCase,
} from '../application/design-approval.use-cases';
import {
  GetPlacementUseCase,
  SavePlacementUseCase,
  ValidatePlacementUseCase,
} from '../application/placement.use-cases';

/** Thin gRPC adapter. Actor parsing and resource authorization live in the use cases. */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class PlacementGrpcController implements DesignPlacementServiceHandler {
  constructor(
    private readonly getUseCase: GetPlacementUseCase,
    private readonly validateUseCase: ValidatePlacementUseCase,
    private readonly saveUseCase: SavePlacementUseCase,
    private readonly approveUseCase: ApproveDesignUseCase,
    private readonly submitUseCase: SubmitDesignForReviewUseCase,
  ) {}

  @GrpcMethod(PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME, 'GetPlacement')
  getPlacement(request: GetPlacementRequest): Promise<PlacementView> {
    return this.getUseCase.execute(request);
  }

  @GrpcMethod(
    PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME,
    'ValidatePlacement',
  )
  validatePlacement(
    request: ValidatePlacementRequest,
  ): Promise<ValidatePlacementResponse> {
    return this.validateUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME, 'SavePlacement')
  savePlacement(request: SavePlacementRequest): Promise<PlacementView> {
    return this.saveUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME, 'ApproveDesign')
  approveDesign(
    request: ApproveDesignRequest,
  ): Promise<DesignTransitionResponse> {
    return this.approveUseCase.execute(request);
  }

  @GrpcMethod(
    PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME,
    'SubmitDesignForReview',
  )
  submitDesignForReview(
    request: SubmitDesignForReviewRequest,
  ): Promise<DesignTransitionResponse> {
    return this.submitUseCase.execute(request);
  }
}
