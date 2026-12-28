import { Injectable } from '@nestjs/common';
import type { CaptureDeviceTransport } from '@app/contracts';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  CaptureDevicePresenceRecord,
  CaptureDevicePresenceStore,
  RecordMqttStatusInput,
  RecordSeenInput,
} from '../application/capture-device-presence';

@Injectable()
export class PrismaCaptureDevicePresence implements CaptureDevicePresenceStore {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async recordMqttStatus(input: RecordMqttStatusInput): Promise<void> {
    const seen =
      input.online === true
        ? { last_seen_at: input.at, last_transport: 'MQTT' }
        : {};
    const firmware =
      input.firmwareVersion === undefined
        ? {}
        : { firmware_version: input.firmwareVersion };
    await this.prisma.capture_device_presence.upsert({
      where: { device_code: input.deviceCode },
      create: {
        device_code: input.deviceCode,
        mqtt_online: input.online,
        mqtt_status_at: input.at,
        ...seen,
        ...firmware,
        updated_at: input.at,
      },
      update: {
        mqtt_online: input.online,
        mqtt_status_at: input.at,
        ...seen,
        ...firmware,
        updated_at: input.at,
      },
    });
  }

  async recordSeen(input: RecordSeenInput): Promise<void> {
    const data = {
      last_seen_at: input.at,
      last_transport: input.transport,
      ...(input.firmwareVersion === undefined
        ? {}
        : { firmware_version: input.firmwareVersion }),
      updated_at: input.at,
    };
    await this.prisma.capture_device_presence.upsert({
      where: { device_code: input.deviceCode },
      create: { device_code: input.deviceCode, ...data },
      update: data,
    });
  }

  async findMany(
    deviceCodes: readonly string[],
  ): Promise<CaptureDevicePresenceRecord[]> {
    if (deviceCodes.length === 0) {
      return [];
    }
    const rows = await this.prisma.capture_device_presence.findMany({
      where: { device_code: { in: [...deviceCodes] } },
    });
    return rows.map((row) => ({
      deviceCode: row.device_code,
      mqttOnline: row.mqtt_online,
      mqttStatusAt: row.mqtt_status_at,
      lastSeenAt: row.last_seen_at,
      lastTransport: toTransport(row.last_transport),
      firmwareVersion: row.firmware_version,
    }));
  }
}

function toTransport(value: string | null): CaptureDeviceTransport | null {
  return value === 'MQTT' || value === 'USB' ? value : null;
}
