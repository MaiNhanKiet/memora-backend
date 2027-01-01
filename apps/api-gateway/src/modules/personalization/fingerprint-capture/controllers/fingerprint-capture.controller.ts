import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { CAPTURE_MAX_ATTEMPTS, PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PrintCaptureGrpcClient } from '../../clients/print-capture-grpc.client';
import {
  ApiCloseCaptureSessionDocs,
  ApiCompleteCaptureSessionDocs,
  ApiCreateCaptureSessionDocs,
  ApiGetCaptureAttemptImageDocs,
  ApiGetCaptureSessionDocs,
  ApiListOrderCaptureSessionsDocs,
  ApiNextCaptureAttemptDocs,
  ApiRejectCaptureAttemptDocs,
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
import { toCaptureAttemptImageResponse } from '../mappers/capture-attempt-image-http.mapper';
import { toCaptureSessionResponse } from '../mappers/capture-session-http.mapper';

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

/** The staff take the print of a customer who has agreed to it. */
@ApiTags('fingerprint-capture')
@Controller()
@RequirePermissions(PERMISSIONS.FINGERPRINT_CAPTURE)
export class FingerprintCaptureController {
  constructor(private readonly prints: PrintCaptureGrpcClient) {}

  @Post('orders/:orderId/fingerprint/capture-sessions')
  @ApiCreateCaptureSessionDocs()
  async createCaptureSession(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CreateCaptureSessionRequestDto,
  ): Promise<CaptureSessionResponseDto> {
    return toCaptureSessionResponse(
      await this.prints.openSession({
        actor: toVerifiedActor(user),
        orderId,
        engravings: body.engravings.map(({ ringItemId, zoneCode }) => ({
          ringItemId,
          zoneCode,
        })),
        deviceCode: body.deviceCode,
        consentVersion: body.consentVersion,
        consentAccepted: body.consentAccepted,
        requestId: body.requestId,
      }),
    );
  }

  @Get('orders/:orderId/fingerprint/capture-sessions')
  @ApiListOrderCaptureSessionsDocs()
  async listOrderCaptureSessions(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<CaptureSessionResponseDto[]> {
    const { items = [] } = await this.prints.listSessions({
      actor: toVerifiedActor(user),
      orderId,
    });
    return items.map(toCaptureSessionResponse);
  }

  @Get('fingerprint/capture-sessions/:sessionId')
  @ApiGetCaptureSessionDocs()
  async getCaptureSession(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<CaptureSessionResponseDto> {
    const actor = toVerifiedActor(user);
    return toCaptureSessionResponse(
      await this.prints.getSession({ actor, sessionId }),
    );
  }

  // The link is a credential for one minute.
  @Get('fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image')
  @Header('Cache-Control', 'no-store')
  @ApiGetCaptureAttemptImageDocs()
  async getCaptureAttemptImage(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('attemptNo', AttemptNoPipe) attemptNo: number,
  ): Promise<CaptureAttemptImageResponseDto> {
    const actor = toVerifiedActor(user);
    return toCaptureAttemptImageResponse(
      await this.prints.getAttemptImage({ actor, sessionId, attemptNo }),
    );
  }

  @Post('fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectCaptureAttemptDocs()
  async rejectCaptureAttempt(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('attemptNo', AttemptNoPipe) attemptNo: number,
  ): Promise<CaptureSessionResponseDto> {
    const actor = toVerifiedActor(user);
    return toCaptureSessionResponse(
      await this.prints.rejectAttempt({ actor, sessionId, attemptNo }),
    );
  }

  @Post('fingerprint/capture-sessions/:sessionId/next-attempt')
  @HttpCode(HttpStatus.OK)
  @ApiNextCaptureAttemptDocs()
  async nextCaptureAttempt(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() { requestId }: NextCaptureAttemptRequestDto,
  ): Promise<NextCaptureAttemptResponseDto> {
    const actor = toVerifiedActor(user);
    const session = await this.prints.requestAttempt({
      actor,
      sessionId,
      requestId,
    });
    return {
      ...toCaptureSessionResponse(session),
      commandDelivered: session.commandDelivered ?? false,
    };
  }

  @Post('fingerprint/capture-sessions/:sessionId/close')
  @HttpCode(HttpStatus.OK)
  @ApiCloseCaptureSessionDocs()
  async closeCaptureSession(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<CaptureSessionResponseDto> {
    const actor = toVerifiedActor(user);
    return toCaptureSessionResponse(
      await this.prints.closeSession({ actor, sessionId }),
    );
  }

  @Post('fingerprint/capture-sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompleteCaptureSessionDocs()
  async completeCaptureSession(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() { attemptNo, name }: CompleteCaptureSessionRequestDto,
  ): Promise<CaptureSessionResponseDto> {
    const actor = toVerifiedActor(user);
    return toCaptureSessionResponse(
      await this.prints.completeSession({ actor, sessionId, attemptNo, name }),
    );
  }
}
