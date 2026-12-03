import type {
  CaptureDevicePresenceState,
  CaptureDeviceTransport,
} from '@app/contracts';
import { FIRMWARE_VERSION } from './device-attempt-payload';

/** A USB device counts as online this long after its last bridge request (long-poll wait 25 s + retries). */
export const USB_ONLINE_WINDOW_MS = 60_000;

/** `last_seen_at` is written at most once per interval per device and transport (in memory, per instance). */
export const PRESENCE_SEEN_WRITE_INTERVAL_MS = 15_000;

/** A status payload is a tiny JSON object; anything bigger is not parsed. */
const MAX_STATUS_PAYLOAD_BYTES = 1024;

/** Row of personalization.capture_device_presence. */
export interface CaptureDevicePresenceRecord {
  readonly deviceCode: string;
  /** Last value of the retained MQTT `status`; null = never received, or cleared. */
  readonly mqttOnline: boolean | null;
  readonly mqttStatusAt: Date | null;
  /** Last signal of any kind (MQTT or USB). */
  readonly lastSeenAt: Date | null;
  readonly lastTransport: CaptureDeviceTransport | null;
  readonly firmwareVersion: string | null;
}

export interface RecordMqttStatusInput {
  readonly deviceCode: string;
  /** null clears the retained status (empty payload). */
  readonly online: boolean | null;
  readonly firmwareVersion: string | undefined;
  readonly at: Date;
}

export interface RecordSeenInput {
  readonly deviceCode: string;
  readonly transport: CaptureDeviceTransport;
  readonly firmwareVersion: string | undefined;
  readonly at: Date;
}

/** Persistence of device presence. Callers only pass registered device codes. */
export interface CaptureDevicePresenceStore {
  /** Upserts mqtt_online, mqtt_status_at and firmware_version; online=true also sets last_seen_at / MQTT. */
  recordMqttStatus(input: RecordMqttStatusInput): Promise<void>;
  /** Upserts last_seen_at and last_transport, and firmware_version when given. */
  recordSeen(input: RecordSeenInput): Promise<void>;
  findMany(
    deviceCodes: readonly string[],
  ): Promise<CaptureDevicePresenceRecord[]>;
}

export const CAPTURE_DEVICE_PRESENCE_STORE = Symbol(
  'CAPTURE_DEVICE_PRESENCE_STORE',
);

export interface ComputedPresence {
  readonly presence: CaptureDevicePresenceState;
  readonly transport: CaptureDeviceTransport | null;
  readonly offlineSince: Date | null;
}

/**
 * Display state, computed at read time (DEVICE-PRESENCE-API section 5):
 * - MQTT status online=true: ONLINE over MQTT.
 * - USB signal within 60 s: ONLINE over USB.
 * - MQTT status online=false, or a stale USB signal: OFFLINE, with offlineSince.
 * - Otherwise UNKNOWN: never seen, or seen only over MQTT without any `status`
 *   (old firmware or a broker ACL without the status topic).
 */
export function computePresence(
  record: CaptureDevicePresenceRecord | undefined,
  now: Date,
): ComputedPresence {
  if (record === undefined) {
    return { presence: 'UNKNOWN', transport: null, offlineSince: null };
  }
  if (record.mqttOnline === true) {
    return { presence: 'ONLINE', transport: 'MQTT', offlineSince: null };
  }
  const usbSeenAt = record.lastTransport === 'USB' ? record.lastSeenAt : null;
  if (
    usbSeenAt !== null &&
    now.getTime() - usbSeenAt.getTime() <= USB_ONLINE_WINDOW_MS
  ) {
    return { presence: 'ONLINE', transport: 'USB', offlineSince: null };
  }
  const mqttOfflineAt =
    record.mqttOnline === false ? record.mqttStatusAt : null;
  const usbOfflineAt =
    usbSeenAt === null
      ? null
      : new Date(usbSeenAt.getTime() + USB_ONLINE_WINDOW_MS);
  if (mqttOfflineAt === null && usbOfflineAt === null) {
    return {
      presence: 'UNKNOWN',
      transport: record.lastTransport,
      offlineSince: null,
    };
  }
  // The newest signal decides: an MQTT offline status after the last USB request, or the USB window end.
  const mqttIsNewest =
    mqttOfflineAt !== null &&
    (usbSeenAt === null || mqttOfflineAt.getTime() >= usbSeenAt.getTime());
  return {
    presence: 'OFFLINE',
    transport: record.lastTransport,
    offlineSince: mqttIsNewest ? mqttOfflineAt : usbOfflineAt,
  };
}

/** Firmware version as reported by the device; anything else is ignored. */
export function parseFirmwareVersion(value: unknown): string | undefined {
  return typeof value === 'string' && FIRMWARE_VERSION.test(value)
    ? value
    : undefined;
}

export type ParsedStatusPayload =
  | { readonly kind: 'CLEAR' }
  | {
      readonly kind: 'STATUS';
      readonly online: boolean;
      readonly firmwareVersion: string | undefined;
    }
  | { readonly kind: 'INVALID' };

/**
 * `memora/capture/{deviceCode}/status`: `{"online":true,"firmwareVersion":"1.0.0"}` from the
 * device, `{"online":false}` from the device or the broker Last Will. An empty payload clears
 * the retained message. Anything else is INVALID.
 */
export function parseStatusPayload(payload: Buffer): ParsedStatusPayload {
  if (payload.length === 0) {
    return { kind: 'CLEAR' };
  }
  if (payload.length > MAX_STATUS_PAYLOAD_BYTES) {
    return { kind: 'INVALID' };
  }
  let value: unknown;
  try {
    value = JSON.parse(payload.toString('utf8'));
  } catch {
    return { kind: 'INVALID' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { kind: 'INVALID' };
  }
  const fields = value as Record<string, unknown>;
  if (typeof fields.online !== 'boolean') {
    return { kind: 'INVALID' };
  }
  return {
    kind: 'STATUS',
    online: fields.online,
    firmwareVersion: parseFirmwareVersion(fields.firmwareVersion),
  };
}
