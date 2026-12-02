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
  CAPTURE_FIRMWARE_VERSION_MAX_LENGTH,
  PERMISSIONS,
} from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiDeviceHelloDocs,
  ApiListCaptureDevicesDocs,
  ApiPullDeviceMessagesDocs,
  ApiRecordDeviceAttemptDocs,
} from '../docs/capture-device-bridge.swagger';
import {
  PullDeviceMessagesQueryDto,
  type DeviceAttemptAcceptedResponseDto,
  type ListCaptureDevicesResponseDto,
  type PullDeviceMessagesResponseDto,
} from '../dto/capture-device-bridge.dto';
import {
  toListCaptureDevicesResponse,
  toPullDeviceMessagesResponse,
} from '../mappers/capture-device-bridge-http.mapper';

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
 * Capture devices: the device picker (PERSO-047) and the USB fallback (PERSO-044..046),
 * where the staff browser bridges the USB serial line to these routes instead of the MQTT
 * broker. The device code comes only from the path; any device code in the body is ignored.
 */
@ApiTags('fingerprint-capture')
@Controller('fingerprint/capture-devices')
@RequirePermissions(PERMISSIONS.SOURCE_CAPTURE)
export class CaptureDeviceBridgeController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-047] GET /api/v1/fingerprint/capture-devices
  @Get()
  @ApiListCaptureDevicesDocs()
  async listDevices(
    @CurrentUser() principal: AuthenticatedPrincipal,
  ): Promise<ListCaptureDevicesResponseDto> {
    const response = await this.personalizationClient.listCaptureDevices({
      actor: toVerifiedActor(principal),
    });
    return toListCaptureDevicesResponse(response);
  }

  // [PERSO-044] POST /api/v1/fingerprint/capture-devices/:deviceCode/hello
  @Post(':deviceCode/hello')
  @HttpCode(HttpStatus.NO_CONTENT)
  @BridgeRateLimit()
  @ApiDeviceHelloDocs()
  async hello(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Req() request: Request,
  ): Promise<void> {
    await this.personalizationClient.deviceHello({
      actor: toVerifiedActor(principal),
      deviceCode,
      firmwareVersion: helloFirmwareVersion(request.body),
    });
  }

  // [PERSO-045] POST /api/v1/fingerprint/capture-devices/:deviceCode/attempts
  @Post(':deviceCode/attempts')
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
  @Get(':deviceCode/messages')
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

/**
 * The device hello body, e.g. {"firmwareVersion":"1.0.0"}: optional, never required.
 * Anything that is not a short string is dropped ("" = not sent).
 */
function helloFirmwareVersion(body: unknown): string {
  if (typeof body !== 'object' || body === null) {
    return '';
  }
  const value = (body as Record<string, unknown>).firmwareVersion;
  return typeof value === 'string' &&
    value.length <= CAPTURE_FIRMWARE_VERSION_MAX_LENGTH
    ? value
    : '';
}
