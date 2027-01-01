import { setTimeout as sleep } from 'node:timers/promises';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CAPTURE_DEVICE_PULL_MAX_LIMIT,
  CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
  PRINT_CAPTURE_REASONS,
  type PrintDevice,
  type PrintDeviceAttemptRequest,
  type PrintDeviceHelloRequest,
  type PrintDeviceListRequest,
  type PrintDeviceListResponse,
  type PrintDevicePullRequest,
  type PrintDevicePullResponse,
} from '@app/contracts';
import { refusal } from '../../shared/application/engraving-errors';
import { statusAt } from '../domain/capture-session';
import { presenceOf } from '../domain/device-presence';
import { CAPTURE_CONFIG, type CaptureConfig } from './capture-config';
import { requireStaff } from './capture-session.use-cases';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';
import {
  DEVICE_OUTBOX,
  type DeviceOutbox,
  type OutboxMessage,
} from './device-channel.port';
import { DeviceInbound, type InboundOutcome } from './device-inbound';
import {
  DEVICE_PRESENCES,
  type DevicePresences,
} from './device-presences.port';
import { toIso } from './session-view';

const POLL_MS = 500;
/** On one instance. A browser needs one; more are tabs that were left open. */
const MAX_WAITING_PULLS = 3;

/** The devices of the store, and the calls of a browser that stands between one and MEMORA. */
@Injectable()
export class CaptureDeviceUseCases {
  private readonly waiting = new Map<string, number>();

  constructor(
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(DEVICE_PRESENCES) private readonly presences: DevicePresences,
    @Inject(DEVICE_OUTBOX) private readonly outbox: DeviceOutbox,
    private readonly inbound: DeviceInbound,
  ) {}

  async list({
    actor,
  }: PrintDeviceListRequest): Promise<PrintDeviceListResponse> {
    requireStaff(actor);
    const { devices } = this.config;
    const codes = devices.map(({ deviceCode }) => deviceCode);
    const [signals, sessions] = await Promise.all([
      this.presences.list(codes),
      this.sessions.ofDevices(codes),
    ]);
    const now = Date.now();
    return {
      devices: devices.map(({ deviceCode, label }, index): PrintDevice => {
        const { last, firmwareVersion } = signals[index];
        const { presence, transport, offlineSince } = presenceOf(
          signals[index],
          now,
        );
        const session = sessions.find(
          (item) =>
            item.deviceCode === deviceCode && statusAt(item, now) !== 'EXPIRED',
        );
        return {
          deviceCode,
          label,
          presence,
          transport,
          firmwareVersion,
          lastSeenAt: last && toIso(last.at),
          offlineSince:
            offlineSince === undefined ? undefined : toIso(offlineSince),
          openSession: session && {
            sessionId: session.id,
            status: session.status,
            orderId: session.orderId,
            expiresAt: toIso(session.expiresAt),
          },
        };
      }),
      serverTime: toIso(now),
    };
  }

  async hello(request: PrintDeviceHelloRequest): Promise<void> {
    requireStaff(request.actor);
    const { deviceCode, firmwareVersion } = request;
    requireHandled(
      await this.inbound.hello(deviceCode, 'USB', firmwareVersion),
    );
  }

  async attempt(request: PrintDeviceAttemptRequest): Promise<void> {
    requireStaff(request.actor);
    const payload = Buffer.from(request.payload ?? []);
    requireHandled(
      await this.inbound.attempt(request.deviceCode, payload, 'USB'),
    );
  }

  /** A message may come twice, never not at all: the device ignores one it knows. */
  async pull(
    request: PrintDevicePullRequest,
  ): Promise<PrintDevicePullResponse> {
    requireStaff(request.actor);
    const { deviceCode, waitSeconds = 0 } = request;
    const after = Number(request.after ?? 0);
    if (
      !Number.isSafeInteger(after) ||
      after < -1 ||
      waitSeconds < 0 ||
      waitSeconds > CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS
    ) {
      throw new BadRequestException('Invalid cursor or wait');
    }
    if (!this.inbound.isRegistered(deviceCode)) {
      throw refusal(PRINT_CAPTURE_REASONS.DEVICE_NOT_REGISTERED);
    }
    // A browser that asks is a device that is there.
    await this.presences.seen(deviceCode, 'USB');
    const from = after === -1 ? await this.outbox.lastSeq(deviceCode) : after;
    const messages = await this.waitFor(deviceCode, from, waitSeconds * 1000);
    return {
      messages: messages.map(({ seq, kind, payloadJson, createdAt }) => ({
        seq: String(seq),
        kind,
        payloadJson,
        createdAt: toIso(createdAt),
      })),
      nextAfter: String(messages.at(-1)?.seq ?? from),
      serverTime: toIso(Date.now()),
    };
  }

  private async waitFor(
    deviceCode: string,
    after: number,
    waitMs: number,
  ): Promise<OutboxMessage[]> {
    const read = () =>
      this.outbox.listAfter(deviceCode, after, CAPTURE_DEVICE_PULL_MAX_LIMIT);
    const deadline = Date.now() + waitMs;
    let messages = await read();
    if (messages.length > 0 || waitMs === 0) return messages;

    const waiting = this.waiting.get(deviceCode) ?? 0;
    if (waiting >= MAX_WAITING_PULLS) {
      throw refusal(PRINT_CAPTURE_REASONS.TOO_MANY_WAITING_PULLS);
    }
    this.waiting.set(deviceCode, waiting + 1);
    try {
      while (messages.length === 0 && Date.now() < deadline) {
        await sleep(Math.min(POLL_MS, deadline - Date.now()));
        messages = await read();
      }
      return messages;
    } finally {
      this.waiting.set(deviceCode, (this.waiting.get(deviceCode) ?? 1) - 1);
    }
  }
}

function requireHandled(outcome: InboundOutcome): void {
  if (outcome === 'UNREGISTERED') {
    throw refusal(PRINT_CAPTURE_REASONS.DEVICE_NOT_REGISTERED);
  }
  if (outcome === 'UNPARSEABLE') {
    throw refusal(PRINT_CAPTURE_REASONS.ATTEMPT_UNPARSEABLE);
  }
}
