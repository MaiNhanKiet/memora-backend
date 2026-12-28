import { Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  DeviceHelloRequest,
  DeviceHelloResponse,
  RecordDeviceAttemptRequest,
  RecordDeviceAttemptResponse,
} from '@app/contracts';
import {
  CaptureDeviceInbound,
  type CaptureInboundOutcome,
} from './capture-device-inbound';
import { CAPTURE_DEVICE_CODE_PATTERN } from './capture.config';
import { captureErrors, CaptureReason } from './capture.errors';

/**
 * PERSO-044 / PERSO-045: the staff browser forwards `hello` and `attempts` of a
 * USB-connected device. Same inbound service as MQTT; only the errors differ, because
 * MQTT can only log an unregistered device or an unparseable attempt. Answers for the
 * device go to the outbox (PERSO-046), never into this response.
 */
@Injectable()
export class CaptureDeviceBridgeUseCase {
  constructor(private readonly inbound: CaptureDeviceInbound) {}

  async hello(request: DeviceHelloRequest): Promise<DeviceHelloResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const deviceCode = requireDeviceCode(request.deviceCode);
    // An empty firmware_version means not sent; invalid values are ignored downstream.
    throwOnFailure(
      await this.inbound.hello(
        deviceCode,
        'USB',
        request.firmwareVersion === '' ? undefined : request.firmwareVersion,
      ),
    );
    return {};
  }

  async recordAttempt(
    request: RecordDeviceAttemptRequest,
  ): Promise<RecordDeviceAttemptResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const deviceCode = requireDeviceCode(request.deviceCode);
    const payload =
      request.payload === undefined
        ? Buffer.alloc(0)
        : Buffer.from(
            request.payload.buffer,
            request.payload.byteOffset,
            request.payload.byteLength,
          );
    throwOnFailure(await this.inbound.attempt(deviceCode, payload, 'USB'));
    return {};
  }
}

export function requireDeviceCode(value: string | undefined): string {
  if (typeof value !== 'string' || !CAPTURE_DEVICE_CODE_PATTERN.test(value)) {
    throw captureErrors.invalid(CaptureReason.INVALID_DEVICE_CODE);
  }
  return value;
}

function throwOnFailure(outcome: CaptureInboundOutcome): void {
  if (outcome === 'UNREGISTERED') {
    throw captureErrors.notFound(CaptureReason.CAPTURE_DEVICE_NOT_REGISTERED);
  }
  if (outcome === 'UNPARSEABLE') {
    throw captureErrors.invalid(CaptureReason.CAPTURE_ATTEMPT_UNPARSEABLE);
  }
}
