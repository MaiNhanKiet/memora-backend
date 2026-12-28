/** MQTT topic name the message stands for: `commands` (start/next/end) or `results`. */
export type DeviceMessageKind = 'commands' | 'results';

export interface AppendDeviceMessageInput {
  readonly deviceCode: string;
  readonly kind: DeviceMessageKind;
  /** The exact MQTT payload. */
  readonly payload: object;
  readonly sessionId?: string;
}

export interface DeviceOutboxMessage {
  /** Table-wide increasing sequence (int64, kept as bigint). */
  readonly seq: bigint;
  readonly kind: DeviceMessageKind;
  readonly payload: unknown;
  readonly createdAt: Date;
}

/** A `commands` row of a session: the command log used for idempotency and `pendingCommand`. */
export interface SessionCommandRecord {
  readonly sessionId: string;
  readonly seq: bigint;
  readonly payload: unknown;
  readonly createdAt: Date;
}

/**
 * Durable device-bound queue for the USB bridge (PERSO-046), the equivalent of MQTT QoS 1
 * with clean=false. For one device, `seq` order is the commit order.
 */
export interface CaptureDeviceOutbox {
  append(input: AppendDeviceMessageInput): Promise<void>;
  /** Messages of the device with seq > afterSeq, ascending, at most `limit`. */
  listAfter(
    deviceCode: string,
    afterSeq: bigint,
    limit: number,
  ): Promise<DeviceOutboxMessage[]>;
  /** Highest seq of the device, or 0 when it has none. */
  latestSeq(deviceCode: string): Promise<bigint>;
  /** `commands` rows (start / next / end) of the sessions, ascending by seq. */
  listCommandsForSessions(
    sessionIds: readonly string[],
  ): Promise<SessionCommandRecord[]>;
  /** The oldest `commands` row whose payload carries this requestId. */
  findCommandByRequestId(
    requestId: string,
  ): Promise<SessionCommandRecord | undefined>;
  /** Deletes messages created before `cutoff`; returns how many. */
  deleteCreatedBefore(cutoff: Date): Promise<number>;
}

export const CAPTURE_DEVICE_OUTBOX = Symbol('CAPTURE_DEVICE_OUTBOX');

/** Kept at least 24 h, and always longer than an open session lives. */
export function outboxRetentionMs(sessionTtlSeconds: number): number {
  return Math.max(2 * sessionTtlSeconds * 1000, 24 * 60 * 60 * 1000);
}
