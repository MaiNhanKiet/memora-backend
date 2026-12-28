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
import { PrintCaptureGrpcClient } from '../../clients/print-capture-grpc.client';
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

/** 30 requests per minute for each client and route. */
const BridgeRateLimit = () =>
  Throttle({ default: { limit: 30, ttl: minutes(1) } });

/**
 * The device picker, and the calls of the staff browser when it connects a device over USB instead
 * of the MQTT broker. The device code comes only from the path; one in the body is ignored.
 */
@ApiTags('fingerprint-capture')
@Controller('fingerprint/capture-devices')
@RequirePermissions(PERMISSIONS.FINGERPRINT_CAPTURE)
export class CaptureDeviceBridgeController {
  constructor(private readonly prints: PrintCaptureGrpcClient) {}

  @Get()
  @ApiListCaptureDevicesDocs()
  async listDevices(
    @CurrentUser() principal: AuthenticatedPrincipal,
  ): Promise<ListCaptureDevicesResponseDto> {
    const response = await this.prints.listDevices({
      actor: toVerifiedActor(principal),
    });
    return toListCaptureDevicesResponse(response);
  }

  @Post(':deviceCode/hello')
  @HttpCode(HttpStatus.NO_CONTENT)
  @BridgeRateLimit()
  @ApiDeviceHelloDocs()
  async hello(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Req() request: Request,
  ): Promise<void> {
    await this.prints.sendHello({
      actor: toVerifiedActor(principal),
      deviceCode,
      firmwareVersion: helloFirmwareVersion(request.body),
    });
  }

  @Post(':deviceCode/attempts')
  @HttpCode(HttpStatus.ACCEPTED)
  @BridgeRateLimit()
  @ApiRecordDeviceAttemptDocs()
  async recordAttempt(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Req() request: Request,
  ): Promise<DeviceAttemptAcceptedResponseDto> {
    // Raw bytes from captureAttemptBodyMiddleware; Commerce reads them like MQTT.
    const body: unknown = request.body;
    await this.prints.sendAttempt({
      actor: toVerifiedActor(principal),
      deviceCode,
      payload: Buffer.isBuffer(body) ? body : Buffer.alloc(0),
    });
    return { accepted: true };
  }

  @Get(':deviceCode/messages')
  @ApiPullDeviceMessagesDocs()
  async pullMessages(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('deviceCode', DeviceCodePipe) deviceCode: string,
    @Query() query: PullDeviceMessagesQueryDto,
  ): Promise<PullDeviceMessagesResponseDto> {
    const response = await this.prints.pullMessages({
      actor: toVerifiedActor(principal),
      deviceCode,
      after: String(query.after ?? -1),
      waitSeconds: query.wait ?? CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
    });
    return toPullDeviceMessagesResponse(response);
  }
}

/**
 * The device hello body, e.g. {"firmwareVersion":"1.0.0"}: optional, never required.
 * Anything that is not a short string is dropped.
 */
function helloFirmwareVersion(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const value = (body as Record<string, unknown>).firmwareVersion;
  return typeof value === 'string' &&
    value.length <= CAPTURE_FIRMWARE_VERSION_MAX_LENGTH
    ? value
    : undefined;
}
