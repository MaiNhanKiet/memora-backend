import type {
  ListCaptureDevicesResponse,
  PullDeviceMessagesResponse,
} from '@app/contracts';
import type {
  CaptureDeviceDto,
  CaptureDeviceMessageDto,
  ListCaptureDevicesResponseDto,
  PullDeviceMessagesResponseDto,
} from '../dto/capture-device-bridge.dto';

export function toPullDeviceMessagesResponse(
  response: PullDeviceMessagesResponse,
): PullDeviceMessagesResponseDto {
  const messages: CaptureDeviceMessageDto[] = [];
  for (const message of response.messages ?? []) {
    const payload = parseObject(message.payloadJson);
    if (payload === undefined) {
      continue;
    }
    messages.push({
      seq: Number(message.seq),
      t: message.kind,
      p: payload,
      createdAt: message.createdAt,
    });
  }
  return {
    messages,
    nextAfter: Number(response.nextAfter),
    serverTime: response.serverTime,
  };
}

/** gRPC drops empty strings and unset messages; HTTP returns them as null. */
export function toListCaptureDevicesResponse(
  response: ListCaptureDevicesResponse,
): ListCaptureDevicesResponseDto {
  return {
    devices: (response.devices ?? []).map((device): CaptureDeviceDto => ({
      deviceCode: device.deviceCode,
      label: device.label || device.deviceCode,
      presence: device.presence,
      transport: device.transport || null,
      firmwareVersion: device.firmwareVersion || null,
      lastSeenAt: device.lastSeenAt || null,
      offlineSince: device.offlineSince || null,
      openSession:
        device.openSession == null
          ? null
          : {
              sessionId: device.openSession.sessionId,
              status: device.openSession.status,
              orderId: device.openSession.orderId,
              expiresAt: device.openSession.expiresAt,
            },
    })),
    serverTime: response.serverTime,
  };
}

/** Operations stores only JSON objects; anything else is skipped, never forwarded raw. */
function parseObject(json: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}
