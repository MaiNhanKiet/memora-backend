import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  type GetArTargetUrlsRequest,
  type GetArTargetUrlsResponse,
  type PersonalizationArTargetServiceHandler,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { GetArTargetUrlsUseCase } from '../application/get-ar-target-urls.use-case';

/** Internal only: the guard verifies the caller's shared secret (Experience). */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ArTargetGrpcController implements PersonalizationArTargetServiceHandler {
  constructor(private readonly useCase: GetArTargetUrlsUseCase) {}

  @GrpcMethod(PERSONALIZATION_AR_TARGET_SERVICE_NAME, 'GetArTargetUrls')
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse> {
    return this.useCase.execute(request);
  }
}
