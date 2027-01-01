import type { DeviceMessage } from '../domain/device-message';

export const DEVICE_CHANNEL = Symbol('DEVICE_CHANNEL');
export const DEVICE_SOURCE = Symbol('DEVICE_SOURCE');
export const DEVICE_OUTBOX = Symbol('DEVICE_OUTBOX');

/** To a device, over every way it can be reached. */
export interface DeviceChannel {
  /** Never rejects. False: the message left on no way at all. */
  send(deviceCode: string, message: DeviceMessage): Promise<boolean>;
}

export type InboundKind = 'attempts' | 'hello' | 'status';

/** From the devices that reach the broker. */
export interface DeviceSource {
  /** Once. `handle` never rejects. */
  start(
    handle: (
      deviceCode: string,
      kind: InboundKind,
      payload: Buffer,
    ) => Promise<void>,
  ): void;
}

export interface OutboxMessage {
  readonly seq: number;
  readonly kind: DeviceMessage['kind'];
  readonly payloadJson: string;
  /** Milliseconds since 1970. */
  readonly createdAt: number;
}

/** Messages for the browser that stands between a USB device and MEMORA. */
export interface DeviceOutbox {
  append(deviceCode: string, message: DeviceMessage): Promise<void>;
  /** 0 when there was none. */
  lastSeq(deviceCode: string): Promise<number>;
  /** Oldest first. */
  listAfter(
    deviceCode: string,
    seq: number,
    limit: number,
  ): Promise<OutboxMessage[]>;
}
