import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME,
  type ArFrameMatch,
  type DecideDesignReviewRequest,
  type DesignReviewDetail,
  type DesignReviewServiceHandler,
  type DesignTransitionResponse,
  type GetDesignReviewRequest,
  type ListDesignReviewsRequest,
  type ListDesignReviewsResponse,
  type ScanDesignReviewArRequest,
  type StartDesignReviewRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import {
  CheckDesignReviewArUseCase,
  DecideDesignReviewUseCase,
  GetDesignReviewUseCase,
  ListDesignReviewsUseCase,
  ScanDesignReviewArUseCase,
  StartDesignReviewUseCase,
} from '../application/design-review.use-cases';

/** Thin gRPC adapter for the Manager design review (PERSO-020..022). */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class DesignReviewGrpcController implements DesignReviewServiceHandler {
  constructor(
    private readonly listUseCase: ListDesignReviewsUseCase,
    private readonly getUseCase: GetDesignReviewUseCase,
    private readonly decideUseCase: DecideDesignReviewUseCase,
    private readonly startUseCase: StartDesignReviewUseCase,
    private readonly arCheckUseCase: CheckDesignReviewArUseCase,
    private readonly arScanUseCase: ScanDesignReviewArUseCase,
  ) {}

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'ListDesignReviews')
  listDesignReviews(
    request: ListDesignReviewsRequest,
  ): Promise<ListDesignReviewsResponse> {
    return this.listUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'GetDesignReview')
  getDesignReview(
    request: GetDesignReviewRequest,
  ): Promise<DesignReviewDetail> {
    return this.getUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'DecideDesignReview')
  decideDesignReview(
    request: DecideDesignReviewRequest,
  ): Promise<DesignTransitionResponse> {
    return this.decideUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'StartDesignReview')
  startDesignReview(
    request: StartDesignReviewRequest,
  ): Promise<DesignTransitionResponse> {
    return this.startUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'CheckDesignReviewAr')
  checkDesignReviewAr(
    request: GetDesignReviewRequest,
  ): Promise<DesignReviewDetail> {
    return this.arCheckUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME, 'ScanDesignReviewAr')
  scanDesignReviewAr(
    request: ScanDesignReviewArRequest,
  ): Promise<ArFrameMatch> {
    return this.arScanUseCase.execute(request);
  }
}
