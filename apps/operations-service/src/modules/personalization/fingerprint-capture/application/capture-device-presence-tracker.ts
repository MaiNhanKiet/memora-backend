import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CaptureDeviceTransport } from '@app/contracts';
import {
  CAPTURE_DEVICE_PRESENCE_STORE,
  PRESENCE_SEEN_WRITE_INTERVAL_MS,
  parseStatusPayload,
  type CaptureDevicePresenceStore,
} from './capture-device-presence';

interface LastWrite {
  readonly at: number;
  readonly transport: CaptureDeviceTransport;
}

/**
 * Records device presence (PERSO-047) from the MQTT `status` topic and from every MQTT or
 * USB signal. Never throws and never logs a payload: a failed write is a warning and the
 * capture flow goes on. Callers pass only registered device codes.
 */
@Injectable()
export class CaptureDevicePresenceTracker {
  private readonly logger = new Logger(CaptureDevicePresenceTracker.name);
  /** Last successful last_seen_at write per device, to limit DB writes. */
  private readonly lastWrites = new Map<string, LastWrite>();

  constructor(
    @Inject(CAPTURE_DEVICE_PRESENCE_STORE)
    private readonly store: CaptureDevicePresenceStore,
  ) {}

  /** Retained MQTT status. An unusable payload is ignored. */
  async status(deviceCode: string, payload: Buffer): Promise<void> {
    const parsed = parseStatusPayload(payload);
    if (parsed.kind === 'INVALID') {
      this.logger.debug(`Ignored an invalid status from ${deviceCode}`);
      return;
    }
    const online = parsed.kind === 'CLEAR' ? null : parsed.online;
    const at = new Date();
    try {
      await this.store.recordMqttStatus({
        deviceCode,
        online,
        firmwareVersion:
          parsed.kind === 'STATUS' ? parsed.firmwareVersion : undefined,
        at,
      });
      if (online === true) {
        this.lastWrites.set(deviceCode, {
          at: at.getTime(),
          transport: 'MQTT',
        });
      }
    } catch (error) {
      this.logger.warn(
        `Status of ${deviceCode} was not stored: ${describe(error)}`,
      );
    }
  }

  /**
   * Any signal from the device. Writes when the transport changed, a firmware version is
   * given, or the last write is older than 15 s.
   */
  async seen(
    deviceCode: string,
    transport: CaptureDeviceTransport,
    firmwareVersion?: string,
  ): Promise<void> {
    const now = Date.now();
    const last = this.lastWrites.get(deviceCode);
    if (
      firmwareVersion === undefined &&
      last !== undefined &&
      last.transport === transport &&
      now - last.at < PRESENCE_SEEN_WRITE_INTERVAL_MS
    ) {
      return;
    }
    try {
      await this.store.recordSeen({
        deviceCode,
        transport,
        firmwareVersion,
        at: new Date(now),
      });
      this.lastWrites.set(deviceCode, { at: now, transport });
    } catch (error) {
      this.logger.warn(
        `Presence of ${deviceCode} was not stored: ${describe(error)}`,
      );
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
