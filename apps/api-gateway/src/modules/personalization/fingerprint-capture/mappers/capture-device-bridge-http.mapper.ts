import type {
  PrintDeviceListResponse,
  PrintDevicePullResponse,
} from '@app/contracts';
import type {
  CaptureDeviceDto,
  CaptureDeviceMessageDto,
  ListCaptureDevicesResponseDto,
  PullDeviceMessagesResponseDto,
} from '../dto/capture-device-bridge.dto';

export function toPullDeviceMessagesResponse(
  response: PrintDevicePullResponse,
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

export function toListCaptureDevicesResponse(
  response: PrintDeviceListResponse,
): ListCaptureDevicesResponseDto {
  return {
    devices: (response.devices ?? []).map((device): CaptureDeviceDto => ({
      deviceCode: device.deviceCode,
      label: device.label,
      presence: device.presence,
      transport: device.transport ?? null,
      firmwareVersion: device.firmwareVersion ?? null,
      lastSeenAt: device.lastSeenAt ?? null,
      offlineSince: device.offlineSince ?? null,
      openSession: device.openSession
        ? {
            sessionId: device.openSession.sessionId,
            status: device.openSession.status,
            orderId: device.openSession.orderId,
            expiresAt: device.openSession.expiresAt,
          }
        : null,
    })),
    serverTime: response.serverTime,
  };
}

/** Commerce writes only JSON objects; anything else is skipped, never forwarded raw. */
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
