import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CAPTURE_MAX_ATTEMPTS, PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiCloseCaptureSessionDocs,
  ApiCompleteCaptureSessionDocs,
  ApiCreateCaptureSessionDocs,
  ApiGetCaptureAttemptImageDocs,
  ApiGetCaptureSessionDocs,
  ApiNextCaptureAttemptDocs,
  ApiRejectCaptureAttemptDocs,
  ApiRetrySourceProcessingDocs,
  ApiListOrderCaptureSessionsDocs,
  ApiListActiveOrderConsentsDocs,
} from '../docs/fingerprint-capture.swagger';
import type { CaptureAttemptImageResponseDto } from '../dto/capture-attempt-image.response.dto';
import type {
  CaptureSessionResponseDto,
  NextCaptureAttemptResponseDto,
} from '../dto/capture-session.response.dto';
import { CompleteCaptureSessionRequestDto } from '../dto/complete-capture-session.request.dto';
import {
  CreateCaptureSessionRequestDto,
  NextCaptureAttemptRequestDto,
} from '../dto/create-capture-session.request.dto';
import type { ConsentListResponseDto } from '../../consent/dto/consent.response.dto';
import { toConsentListResponse } from '../../consent/mappers/consent-http.mapper';
import { toCaptureAttemptImageResponse } from '../mappers/capture-attempt-image-http.mapper';
import { toCaptureSessionResponse } from '../mappers/capture-session-http.mapper';
import type { SourceProcessingResponseDto } from '../../sources/dto/source-processing.response.dto';
import { toSourceProcessingResponse } from '../../sources/mappers/source-processing-http.mapper';

const ATTEMPT_NO_MESSAGE = `attemptNo must be an integer between 1 and ${CAPTURE_MAX_ATTEMPTS}`;

/** Path `attemptNo`: an integer 1..CAPTURE_MAX_ATTEMPTS, otherwise 400. */
export class AttemptNoPipe extends ParseIntPipe {
  constructor() {
    super({
      exceptionFactory: () => new BadRequestException(ATTEMPT_NO_MESSAGE),
    });
  }

  override async transform(
    value: string,
    metadata: Parameters<ParseIntPipe['transform']>[1],
  ): Promise<number> {
    const attemptNo = await super.transform(value, metadata);
    if (attemptNo < 1 || attemptNo > CAPTURE_MAX_ATTEMPTS) {
      throw new BadRequestException(ATTEMPT_NO_MESSAGE);
    }
    return attemptNo;
  }
}

@ApiTags('fingerprint-capture')
@Controller()
@RequirePermissions(PERMISSIONS.SOURCE_CAPTURE)
export class FingerprintCaptureController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-005] POST /api/v1/orders/:orderId/fingerprint/capture-sessions
  @Post('orders/:orderId/fingerprint/capture-sessions')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateCaptureSessionDocs()
  async createCaptureSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CreateCaptureSessionRequestDto,
  ): Promise<CaptureSessionResponseDto> {
    const session = await this.personalizationClient.createCaptureSession({
      actor: toVerifiedActor(principal),
      orderId,
      consentId: body.consentId,
      deviceCode: body.deviceCode,
      requestId: body.requestId,
    });
    return toCaptureSessionResponse(session);
  }

  // [PERSO-006] GET /api/v1/fingerprint/capture-sessions/:sessionId
  @Get('fingerprint/capture-sessions/:sessionId')
  @ApiGetCaptureSessionDocs()
  async getCaptureSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<CaptureSessionResponseDto> {
    const session = await this.personalizationClient.getCaptureSession({
      actor: toVerifiedActor(principal),
      sessionId,
    });
    return toCaptureSessionResponse(session);
  }

  // [PERSO-008] POST /api/v1/fingerprint/capture-sessions/:sessionId/complete
  @Post('fingerprint/capture-sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompleteCaptureSessionDocs()
  async completeCaptureSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: CompleteCaptureSessionRequestDto,
  ): Promise<CaptureSessionResponseDto> {
    const session = await this.personalizationClient.completeCaptureSession({
      actor: toVerifiedActor(principal),
      sessionId,
      attemptNo: body.attemptNo,
    });
    return toCaptureSessionResponse(session);
  }

  // [PERSO-026] GET /api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image
  @Get('fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image')
  @ApiGetCaptureAttemptImageDocs()
  async getCaptureAttemptImage(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('attemptNo', AttemptNoPipe) attemptNo: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CaptureAttemptImageResponseDto> {
    // The presigned URL is a short-lived credential: never cache it.
    response.setHeader('Cache-Control', 'no-store');
    const image = await this.personalizationClient.getCaptureAttemptImage({
      actor: toVerifiedActor(principal),
      sessionId,
      attemptNo,
    });
    return toCaptureAttemptImageResponse(image);
  }

  // [PERSO-027] POST /api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/reject
  @Post('fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectCaptureAttemptDocs()
  async rejectCaptureAttempt(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('attemptNo', AttemptNoPipe) attemptNo: number,
  ): Promise<CaptureSessionResponseDto> {
    const session = await this.personalizationClient.rejectCaptureAttempt({
      actor: toVerifiedActor(principal),
      sessionId,
      attemptNo,
    });
    return toCaptureSessionResponse(session);
  }

  // [PERSO-028] POST /api/v1/fingerprint/capture-sessions/:sessionId/next-attempt
  @Post('fingerprint/capture-sessions/:sessionId/next-attempt')
  @HttpCode(HttpStatus.OK)
  @ApiNextCaptureAttemptDocs()
  async nextCaptureAttempt(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: NextCaptureAttemptRequestDto,
  ): Promise<NextCaptureAttemptResponseDto> {
    const session = await this.personalizationClient.nextCaptureAttempt({
      actor: toVerifiedActor(principal),
      sessionId,
      requestId: body.requestId,
    });
    return {
      ...toCaptureSessionResponse(session),
      commandDelivered: session.commandDelivered === true,
    };
  }

  // [PERSO-029] POST /api/v1/fingerprint/capture-sessions/:sessionId/close
  @Post('fingerprint/capture-sessions/:sessionId/close')
  @HttpCode(HttpStatus.OK)
  @ApiCloseCaptureSessionDocs()
  async closeCaptureSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<CaptureSessionResponseDto> {
    const session = await this.personalizationClient.closeCaptureSession({
      actor: toVerifiedActor(principal),
      sessionId,
    });
    return toCaptureSessionResponse(session);
  }

  // [PERSO-043] GET /api/v1/orders/:orderId/fingerprint/capture-sessions
  @Get('orders/:orderId/fingerprint/capture-sessions')
  @ApiListOrderCaptureSessionsDocs()
  async listOrderCaptureSessions(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<CaptureSessionResponseDto[]> {
    const response = await this.personalizationClient.listOrderCaptureSessions({
      actor: toVerifiedActor(principal),
      orderId,
    });
    return (response.items ?? []).map(toCaptureSessionResponse);
  }

  // [PERSO-044] GET /api/v1/admin/orders/:orderId/consents
  @Get('admin/orders/:orderId/consents')
  @ApiListActiveOrderConsentsDocs()
  async listActiveOrderConsents(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<ConsentListResponseDto> {
    const response = await this.personalizationClient.listActiveOrderConsents({
      actor: toVerifiedActor(principal),
      orderId,
    });
    return toConsentListResponse(response);
  }

  // [PERSO-040] POST /api/v1/personalization-sources/:sourceId/processing/retry
  @Post('personalization-sources/:sourceId/processing/retry')
  @HttpCode(HttpStatus.OK)
  @ApiRetrySourceProcessingDocs()
  async retrySourceProcessing(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sourceId', ParseUUIDPipe) sourceId: string,
  ): Promise<SourceProcessingResponseDto> {
    const response = await this.personalizationClient.retrySourceProcessing({
      actor: toVerifiedActor(principal),
      sourceId,
    });
    return toSourceProcessingResponse(response);
  }
}
