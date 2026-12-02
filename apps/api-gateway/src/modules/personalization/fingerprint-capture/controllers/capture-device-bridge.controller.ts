import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  type PipeTransform,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import {
  CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
  PERMISSIONS,
} from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiDeviceHelloDocs,
  ApiPullDeviceMessagesDocs,
  ApiRecordDeviceAttemptDocs,
} from '../docs/capture-device-bridge.swagger';
import {
  PullDeviceMessagesQueryDto,
  type DeviceAttemptAcceptedResponseDto,
  type PullDeviceMessagesResponseDto,
} from '../dto/capture-device-bridge.dto';
import { toPullDeviceMessagesResponse } from '../mappers/capture-device-bridge-http.mapper';

const DEVICE_CODE = /^[A-Za-z0-9_-]{1,80}$/;

/** Path `deviceCode`: `^[A-Za-z0-9_-]{1,80}$`, otherwise 400. */
export class DeviceCodePipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!DEVICE_CODE.test(value)) {
      throw new BadRequestException('INVALID_DEVICE_CODE');
    }
    return value;
  }
}

/** 30 requests per minute per client and route (USB bridge spec section 6). */
const BridgeRateLimit = () =>
  Throttle({ default: { limit: 30, ttl: minutes(1) } });

/**
 * PERSO-044..046: USB fallback for the fingerprint capture device. The staff browser
 * bridges the USB serial line to these routes instead of the MQTT broker. The device
 * code comes only from the path; any device code in the body is ignored.
 */
@ApiTags('fingerprint-capture')
@Controller('fingerprint/capture-devices/:deviceCode')
@RequirePermissions(PERMISSIONS.SOURCE_CAPTURE)
export class CaptureDeviceBridgeController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-044] POST /api/v1/fingerprint/capture-devices/:deviceCode/hello
  @Post('hello')
  @HttpCode(HttpStatus.NO_CONTENT)
  @BridgeRateLimit()
  @ApiDeviceHelloDocs()
  async hello(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
  ): Promise<void> {
    await this.personalizationClient.deviceHello({
      actor: toVerifiedActor(principal),
      deviceCode,
    });
  }

  // [PERSO-045] POST /api/v1/fingerprint/capture-devices/:deviceCode/attempts
  @Post('attempts')
  @HttpCode(HttpStatus.ACCEPTED)
  @BridgeRateLimit()
  @ApiRecordDeviceAttemptDocs()
  async recordAttempt(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Req() request: Request,
  ): Promise<DeviceAttemptAcceptedResponseDto> {
    // Raw bytes from captureAttemptBodyMiddleware; Operations parses them like MQTT.
    const body: unknown = request.body;
    await this.personalizationClient.recordDeviceAttempt({
      actor: toVerifiedActor(principal),
      deviceCode,
      payload: Buffer.isBuffer(body) ? body : Buffer.alloc(0),
    });
    return { accepted: true };
  }

  // [PERSO-046] GET /api/v1/fingerprint/capture-devices/:deviceCode/messages
  @Get('messages')
  @ApiPullDeviceMessagesDocs()
  async pullMessages(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Query() query: PullDeviceMessagesQueryDto,
  ): Promise<PullDeviceMessagesResponseDto> {
    const response = await this.personalizationClient.pullDeviceMessages({
      actor: toVerifiedActor(principal),
      deviceCode,
      after: String(query.after ?? -1),
      waitSeconds: query.wait ?? CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
      limit: 0,
    });
    return toPullDeviceMessagesResponse(response);
  }
}
