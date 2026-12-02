import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CAPTURE_DEVICE_PULL_MAX_LIMIT,
  CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
  type DeviceMessage,
  type PullDeviceMessagesRequest,
  type PullDeviceMessagesResponse,
} from '@app/contracts';
import { requireDeviceCode } from './capture-device-bridge.use-case';
import { CaptureDeviceInbound } from './capture-device-inbound';
import {
  CAPTURE_DEVICE_OUTBOX,
  type CaptureDeviceOutbox,
  type DeviceOutboxMessage,
} from './capture-device-outbox';
import { captureErrors, CaptureReason } from './capture.errors';

/** How often a waiting pull checks the outbox again. */
export const PULL_POLL_INTERVAL_MS = 500;
/** Waiting pulls per device on one Operations instance; more are 429. */
export const MAX_WAITING_PULLS_PER_DEVICE = 3;

const CURSOR = /^(-1|0|[1-9][0-9]{0,18})$/;
const INT64_MAX = 9_223_372_036_854_775_807n;

/**
 * PERSO-046: device-bound messages for the USB bridge, as an HTTP long-poll through the
 * Gateway. `after = -1` starts at the current cursor, so messages of closed sessions are
 * not replayed. Delivery is at-least-once; the device ignores repeats.
 */
@Injectable()
export class PullDeviceMessagesUseCase {
  private readonly waiting = new Map<string, number>();

  constructor(
    @Inject(CAPTURE_DEVICE_OUTBOX) private readonly outbox: CaptureDeviceOutbox,
    private readonly inbound: CaptureDeviceInbound,
  ) {}

  async execute(
    request: PullDeviceMessagesRequest,
  ): Promise<PullDeviceMessagesResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const deviceCode = requireDeviceCode(request.deviceCode);
    const after = parseCursor(request.after);
    const waitMs = parseWaitSeconds(request.waitSeconds) * 1000;
    const limit = parseLimit(request.limit);
    if (!this.inbound.isRegistered(deviceCode)) {
      throw captureErrors.notFound(CaptureReason.CAPTURE_DEVICE_NOT_REGISTERED);
    }
    // An open bridge keeps the device ONLINE over USB (PERSO-047); write-limited, never fails.
    this.inbound.seen(deviceCode, 'USB');

    const cursor =
      after === undefined ? await this.outbox.latestSeq(deviceCode) : after;
    let messages = await this.outbox.listAfter(deviceCode, cursor, limit);
    if (messages.length === 0 && waitMs > 0) {
      messages = await this.waitForMessages(deviceCode, cursor, limit, waitMs);
    }
    return {
      messages: messages.map(toDeviceMessage),
      nextAfter: (messages.length === 0
        ? cursor
        : messages[messages.length - 1].seq
      ).toString(),
      serverTime: new Date().toISOString(),
    };
  }

  private async waitForMessages(
    deviceCode: string,
    cursor: bigint,
    limit: number,
    waitMs: number,
  ): Promise<DeviceOutboxMessage[]> {
    const active = this.waiting.get(deviceCode) ?? 0;
    if (active >= MAX_WAITING_PULLS_PER_DEVICE) {
      throw captureErrors.tooManyRequests(CaptureReason.TOO_MANY_WAITING_PULLS);
    }
    this.waiting.set(deviceCode, active + 1);
    try {
      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await sleep(Math.min(PULL_POLL_INTERVAL_MS, deadline - Date.now()));
        const messages = await this.outbox.listAfter(deviceCode, cursor, limit);
        if (messages.length > 0) {
          return messages;
        }
      }
      return [];
    } finally {
      const left = (this.waiting.get(deviceCode) ?? 1) - 1;
      if (left <= 0) {
        this.waiting.delete(deviceCode);
      } else {
        this.waiting.set(deviceCode, left);
      }
    }
  }
}

/** Returns undefined for -1 (current cursor). A missing field is 0, the proto3 default. */
function parseCursor(value: string | undefined): bigint | undefined {
  const text = value === undefined ? '0' : String(value);
  if (!CURSOR.test(text)) {
    throw captureErrors.invalid(CaptureReason.INVALID_CURSOR);
  }
  if (text === '-1') {
    return undefined;
  }
  const cursor = BigInt(text);
  if (cursor > INT64_MAX) {
    throw captureErrors.invalid(CaptureReason.INVALID_CURSOR);
  }
  return cursor;
}

function parseWaitSeconds(value: number | undefined): number {
  const wait = value ?? 0;
  if (
    !Number.isInteger(wait) ||
    wait < 0 ||
    wait > CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS
  ) {
    throw captureErrors.invalid(CaptureReason.INVALID_WAIT);
  }
  return wait;
}

function parseLimit(value: number | undefined): number {
  const limit = value ?? 0;
  if (
    !Number.isInteger(limit) ||
    limit < 0 ||
    limit > CAPTURE_DEVICE_PULL_MAX_LIMIT
  ) {
    throw captureErrors.invalid(CaptureReason.INVALID_LIMIT);
  }
  return limit === 0 ? CAPTURE_DEVICE_PULL_MAX_LIMIT : limit;
}

function toDeviceMessage(message: DeviceOutboxMessage): DeviceMessage {
  return {
    seq: message.seq.toString(),
    kind: message.kind,
    payloadJson: JSON.stringify(message.payload),
    createdAt: message.createdAt.toISOString(),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(ms, 0)));
}
