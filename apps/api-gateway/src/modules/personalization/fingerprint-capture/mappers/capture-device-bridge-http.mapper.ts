import type { PullDeviceMessagesResponse } from '@app/contracts';
import type {
  CaptureDeviceMessageDto,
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
