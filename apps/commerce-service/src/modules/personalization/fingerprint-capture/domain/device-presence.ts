import { isRecord } from '@app/common';
import type {
  CaptureDevicePresenceState,
  CaptureDeviceTransport,
} from '@app/contracts';
import { readFirmwareVersion, readJson } from './device-message';

/** A browser asks again after 25 seconds, so this is two calls that did not come. */
const USB_ONLINE_MS = 60_000;
const MAX_STATUS_BYTES = 1024;

/** The last signals of a device, in milliseconds since 1970. */
export interface DeviceSignals {
  /** Its retained MQTT status. Absent: there is none. */
  readonly mqtt?: { readonly isOnline: boolean; readonly at: number };
  /** Of any kind. */
  readonly last?: {
    readonly transport: CaptureDeviceTransport;
    readonly at: number;
  };
  readonly firmwareVersion?: string;
}

export interface DevicePresence {
  readonly presence: CaptureDevicePresenceState;
  readonly transport?: CaptureDeviceTransport;
  readonly offlineSince?: number;
}

/**
 * MQTT says itself whether a device is there; over USB only its calls do. A device that was seen
 * over MQTT and never sent a status is UNKNOWN: its program is older than the status.
 */
export function presenceOf(
  { mqtt, last }: DeviceSignals,
  now: number,
): DevicePresence {
  if (mqtt?.isOnline) return { presence: 'ONLINE', transport: 'MQTT' };
  const usbAt = last?.transport === 'USB' ? last.at : undefined;
  if (usbAt !== undefined && now - usbAt <= USB_ONLINE_MS) {
    return { presence: 'ONLINE', transport: 'USB' };
  }
  // The newest signal says since when.
  if (mqtt && (usbAt === undefined || mqtt.at >= usbAt)) {
    return {
      presence: 'OFFLINE',
      transport: last?.transport,
      offlineSince: mqtt.at,
    };
  }
  return usbAt === undefined
    ? { presence: 'UNKNOWN', transport: last?.transport }
    : {
        presence: 'OFFLINE',
        transport: 'USB',
        offlineSince: usbAt + USB_ONLINE_MS,
      };
}

export interface DeviceStatus {
  /** Undefined: the device took its status back (an empty message). */
  readonly isOnline?: boolean;
  readonly firmwareVersion?: string;
}

/** `{"online":true,"firmwareVersion":"1.0.0"}`. Undefined: not a status. */
export function readStatus(payload: Buffer): DeviceStatus | undefined {
  if (payload.length === 0) return {};
  if (payload.length > MAX_STATUS_BYTES) return undefined;
  const body = readJson(payload);
  if (!isRecord(body) || typeof body.online !== 'boolean') return undefined;
  return {
    isOnline: body.online,
    firmwareVersion: readFirmwareVersion(body.firmwareVersion),
  };
}
