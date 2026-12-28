import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DEVICE_OUTBOX,
  type DeviceChannel,
  type DeviceOutbox,
} from '../application/device-channel.port';
import type { DeviceMessage } from '../domain/device-message';
import { MqttLink } from './mqtt-link';

/** MQTT waits for the broker. What is late is still sent when the broker is back. */
const WAIT_MS = 2000;

/**
 * Every message goes over MQTT and into the outbox of the browser: nobody knows how a device is
 * connected, and it ignores what it has heard.
 */
@Injectable()
export class DeviceChannels implements DeviceChannel {
  private readonly logger = new Logger(DeviceChannels.name);

  constructor(
    private readonly mqtt: MqttLink,
    @Inject(DEVICE_OUTBOX) private readonly outbox: DeviceOutbox,
  ) {}

  async send(deviceCode: string, message: DeviceMessage): Promise<boolean> {
    const ways = [
      this.outbox.append(deviceCode, message),
      ...(this.mqtt.isOn ? [this.mqtt.publish(deviceCode, message)] : []),
    ];
    const results = await Promise.allSettled(ways.map(inTime));
    const isSent = results.some(({ status }) => status === 'fulfilled');
    if (!results.every(({ status }) => status === 'fulfilled')) {
      this.logger.warn(
        `A message to ${deviceCode} was ${isSent ? 'late on one way' : 'not sent'}`,
      );
    }
    return isSent;
  }
}

function inTime(work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Too late')), WAIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
