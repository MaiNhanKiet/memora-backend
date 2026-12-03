import { Logger } from '@nestjs/common';
import type { CaptureDeviceGateway } from '../application/capture-device.gateway';

/**
 * An MQTT publish with QoS 1 waits for the broker's PUBACK and never settles while the
 * broker is down, so each channel gets a bounded wait. A timed-out MQTT message is still
 * delivered when the client reconnects.
 */
export const DEVICE_CHANNEL_TIMEOUT_MS = 2_000;

export interface NamedDeviceChannel {
  readonly name: string;
  readonly gateway: CaptureDeviceGateway;
}

/**
 * Sends every device-bound message on all channels (MQTT and the USB outbox). A failing
 * channel never blocks the others; the call rejects only when every channel failed, and
 * callers keep logging that as before.
 */
export class CompositeCaptureDeviceGateway implements CaptureDeviceGateway {
  private readonly logger = new Logger(CompositeCaptureDeviceGateway.name);

  constructor(
    private readonly channels: readonly NamedDeviceChannel[],
    private readonly timeoutMs: number = DEVICE_CHANNEL_TIMEOUT_MS,
  ) {}

  publishStart(
    ...args: Parameters<CaptureDeviceGateway['publishStart']>
  ): Promise<void> {
    return this.fanOut('start', (gateway) => gateway.publishStart(...args));
  }

  publishResult(
    ...args: Parameters<CaptureDeviceGateway['publishResult']>
  ): Promise<void> {
    return this.fanOut('result', (gateway) => gateway.publishResult(...args));
  }

  publishEnd(
    ...args: Parameters<CaptureDeviceGateway['publishEnd']>
  ): Promise<void> {
    return this.fanOut('end', (gateway) => gateway.publishEnd(...args));
  }

  publishNext(
    ...args: Parameters<CaptureDeviceGateway['publishNext']>
  ): Promise<void> {
    return this.fanOut('next', (gateway) => gateway.publishNext(...args));
  }

  private async fanOut(
    label: string,
    send: (gateway: CaptureDeviceGateway) => Promise<void>,
  ): Promise<void> {
    const settled = await Promise.allSettled(
      this.channels.map((channel) =>
        withTimeout(send(channel.gateway), this.timeoutMs, channel.name),
      ),
    );
    const failures: unknown[] = [];
    settled.forEach((outcome, index) => {
      if (outcome.status === 'rejected') {
        failures.push(outcome.reason);
        this.logger.warn(
          `${label} was not sent on ${this.channels[index].name}: ${describe(outcome.reason)}`,
        );
      }
    });
    if (failures.length === this.channels.length) {
      throw failures[0] instanceof Error
        ? failures[0]
        : new Error(`${label} was not sent on any device channel`);
    }
  }
}

function withTimeout(
  promise: Promise<void>,
  timeoutMs: number,
  name: string,
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${name} did not answer in ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
