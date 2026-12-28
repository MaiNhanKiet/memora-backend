import type { CaptureDeviceTransport } from '@app/contracts';
import type { DeviceSignals, DeviceStatus } from '../domain/device-presence';

export const DEVICE_PRESENCES = Symbol('DEVICE_PRESENCES');

/** The last signals of every device. Only registered device codes come here. */
export interface DevicePresences {
  /** Never rejects: a device goes on without it. */
  seen(
    deviceCode: string,
    transport: CaptureDeviceTransport,
    firmwareVersion?: string,
  ): Promise<void>;
  /** Of the retained MQTT status. Never rejects. */
  status(deviceCode: string, status: DeviceStatus): Promise<void>;
  /** In the same order. */
  list(deviceCodes: readonly string[]): Promise<DeviceSignals[]>;
}
