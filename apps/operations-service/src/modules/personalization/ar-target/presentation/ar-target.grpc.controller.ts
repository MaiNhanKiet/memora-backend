import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  type GetArTargetUrlsRequest,
  type GetArTargetUrlsResponse,
  type GetSignatureArtworkUrlRequest,
  type GetSignatureArtworkUrlResponse,
  type PersonalizationArTargetServiceHandler,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { GetArTargetUrlsUseCase } from '../application/get-ar-target-urls.use-case';
import { GetSignatureArtworkUrlUseCase } from '../application/get-signature-artwork-url.use-case';

/** Internal only: the guard verifies the caller's shared secret (Experience). */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ArTargetGrpcController implements PersonalizationArTargetServiceHandler {
  constructor(
    private readonly useCase: GetArTargetUrlsUseCase,
    private readonly signatureArtwork: GetSignatureArtworkUrlUseCase,
  ) {}

  @GrpcMethod(PERSONALIZATION_AR_TARGET_SERVICE_NAME, 'GetArTargetUrls')
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse> {
    return this.useCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_AR_TARGET_SERVICE_NAME, 'GetSignatureArtworkUrl')
  getSignatureArtworkUrl(
    request: GetSignatureArtworkUrlRequest,
  ): Promise<GetSignatureArtworkUrlResponse> {
    return this.signatureArtwork.execute(request);
  }
}
