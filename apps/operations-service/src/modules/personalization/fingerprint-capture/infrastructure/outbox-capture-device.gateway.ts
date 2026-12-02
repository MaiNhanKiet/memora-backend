import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  CaptureDeviceGateway,
  DeviceResult,
  EndCommand,
  NextCommand,
  StartCommand,
} from '../application/capture-device.gateway';
import {
  CAPTURE_DEVICE_OUTBOX,
  outboxRetentionMs,
  type CaptureDeviceOutbox,
  type DeviceMessageKind,
} from '../application/capture-device-outbox';
import {
  CAPTURE_CONFIG,
  type CaptureConfig,
} from '../application/capture.config';

/** Old rows are cleaned at most once per interval, after an append. */
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Writes every device-bound message to the outbox (USB bridge, PERSO-046). Works without
 * the MQTT broker. Logs never contain payloads.
 */
@Injectable()
export class OutboxCaptureDeviceGateway implements CaptureDeviceGateway {
  private readonly logger = new Logger(OutboxCaptureDeviceGateway.name);
  private lastCleanupAt = 0;

  constructor(
    @Inject(CAPTURE_DEVICE_OUTBOX) private readonly outbox: CaptureDeviceOutbox,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
  ) {}

  publishStart(deviceCode: string, command: StartCommand): Promise<void> {
    return this.append(deviceCode, 'commands', command, command.sessionId);
  }

  publishResult(deviceCode: string, result: DeviceResult): Promise<void> {
    return this.append(deviceCode, 'results', result, result.sessionId);
  }

  publishEnd(deviceCode: string, command: EndCommand): Promise<void> {
    return this.append(deviceCode, 'commands', command, command.sessionId);
  }

  publishNext(deviceCode: string, command: NextCommand): Promise<void> {
    return this.append(deviceCode, 'commands', command, command.sessionId);
  }

  private async append(
    deviceCode: string,
    kind: DeviceMessageKind,
    payload: object,
    sessionId: string,
  ): Promise<void> {
    await this.outbox.append({
      deviceCode,
      kind,
      payload,
      // An INVALID_MESSAGE result may echo a session id that does not exist; it is only a lookup key.
      sessionId,
    });
    this.cleanupIfDue();
  }

  private cleanupIfDue(): void {
    const now = Date.now();
    if (now - this.lastCleanupAt < CLEANUP_INTERVAL_MS) {
      return;
    }
    this.lastCleanupAt = now;
    const cutoff = new Date(
      now - outboxRetentionMs(this.config.sessionTtlSeconds),
    );
    this.outbox.deleteCreatedBefore(cutoff).then(
      (count) => {
        if (count > 0) {
          this.logger.log(`Deleted ${count} expired device messages`);
        }
      },
      (error: unknown) => {
        this.logger.warn(
          `Device message cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      },
    );
  }
}
