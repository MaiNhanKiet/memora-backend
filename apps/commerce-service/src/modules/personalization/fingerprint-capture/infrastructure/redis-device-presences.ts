import { Injectable, Logger } from '@nestjs/common';
import type { CaptureDeviceTransport } from '@app/contracts';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { DevicePresences } from '../application/device-presences.port';
import type { DeviceSignals, DeviceStatus } from '../domain/device-presence';

/** A device that says nothing for so long is as good as new. */
const KEEP_MS = 30 * 24 * 60 * 60_000;
/** A browser that waits for messages is there all the time: once in a while is enough. */
const WRITE_EVERY_MS = 15_000;

const presenceKey = (code: string) => `fingerprint:device:${code}:presence`;

@Injectable()
export class RedisDevicePresences implements DevicePresences {
  private readonly logger = new Logger(RedisDevicePresences.name);
  private readonly written = new Map<string, { at: number; by: string }>();

  constructor(private readonly redis: RedisService) {}

  async seen(
    deviceCode: string,
    transport: CaptureDeviceTransport,
    firmwareVersion?: string,
  ): Promise<void> {
    const now = Date.now();
    const last = this.written.get(deviceCode);
    if (
      firmwareVersion === undefined &&
      last?.by === transport &&
      now - last.at < WRITE_EVERY_MS
    ) {
      return;
    }
    await this.write(deviceCode, {
      lastTransport: transport,
      lastAt: now,
      ...(firmwareVersion !== undefined && { firmwareVersion }),
    });
    this.written.set(deviceCode, { at: now, by: transport });
  }

  async status(
    deviceCode: string,
    { isOnline, firmwareVersion }: DeviceStatus,
  ): Promise<void> {
    const now = Date.now();
    await this.write(deviceCode, {
      mqttOnline: isOnline === undefined ? '' : String(isOnline),
      mqttAt: now,
      ...(isOnline && { lastTransport: 'MQTT', lastAt: now }),
      ...(firmwareVersion !== undefined && { firmwareVersion }),
    });
  }

  async list(deviceCodes: readonly string[]): Promise<DeviceSignals[]> {
    return this.redis.run((client) =>
      Promise.all(
        deviceCodes.map(async (code) =>
          readSignals(await client.hgetall(presenceKey(code))),
        ),
      ),
    );
  }

  private async write(
    deviceCode: string,
    fields: Record<string, string | number>,
  ): Promise<void> {
    const key = presenceKey(deviceCode);
    try {
      await this.redis.run((client) =>
        client.multi().hset(key, fields).pexpire(key, KEEP_MS).exec(),
      );
    } catch {
      // `RedisService` has logged why.
      this.logger.warn(`The presence of ${deviceCode} was not stored`);
    }
  }
}

function readSignals(fields: Record<string, string>): DeviceSignals {
  const { mqttOnline, mqttAt, lastTransport, lastAt, firmwareVersion } = fields;
  return {
    mqtt: mqttOnline
      ? { isOnline: mqttOnline === 'true', at: Number(mqttAt) }
      : undefined,
    last: lastTransport
      ? {
          transport: lastTransport as CaptureDeviceTransport,
          at: Number(lastAt),
        }
      : undefined,
    firmwareVersion,
  };
}
