import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, type MqttClient } from 'mqtt';
import type {
  DeviceSource,
  InboundKind,
} from '../application/device-channel.port';
import type { DeviceMessage } from '../domain/device-message';

const TOPIC =
  /^memora\/capture\/([A-Za-z0-9_-]{1,80})\/(attempts|hello|status)$/;
const SUBSCRIPTIONS = ['attempts', 'hello', 'status'].map(
  (kind) => `memora/capture/+/${kind}`,
);
/**
 * The name the broker knows from before V3. With `clean: false` it keeps the messages of the devices
 * under this name while Commerce restarts, and gives them to one instance at a time.
 */
const CLIENT_ID = 'memora-operations';

/**
 * The connection to the broker. Off while OPERATIONS_MQTT_* is not set. Uses `mqtt` itself: the
 * transport of Nest would wrap the JSON of the devices. Messages are never logged.
 */
@Injectable()
export class MqttLink implements DeviceSource, OnApplicationShutdown {
  private readonly logger = new Logger(MqttLink.name);
  private client?: MqttClient;

  constructor(private readonly config: ConfigService) {}

  get isOn(): boolean {
    return this.client !== undefined;
  }

  start(handle: Parameters<DeviceSource['start']>[0]): void {
    const url = this.config.get<string>('commerce.mqttUrl');
    const username = this.config.get<string>('commerce.mqttUsername');
    const password = this.config.get<string>('commerce.mqttPassword');
    if (!url || !username || !password) {
      this.logger.warn(
        'OPERATIONS_MQTT_* is not set: fingerprint devices are only reached over USB',
      );
      return;
    }
    const client = connect(url, {
      clientId: CLIENT_ID,
      clean: false,
      username,
      password,
      keepalive: 30,
      connectTimeout: 10_000,
      reconnectPeriod: 5000,
    });
    this.client = client;
    client.on('connect', () => {
      this.logger.log('Connected to the MQTT broker');
      // Again after every connection: the broker may have lost them.
      client.subscribe(SUBSCRIPTIONS, { qos: 1 }, (error) => {
        if (error) this.logger.error(`Not subscribed: ${error.message}`);
      });
    });
    client.on('offline', () => this.logger.warn('No MQTT broker'));
    client.on('error', (error) => this.logger.error(`MQTT: ${error.message}`));
    client.on('message', (topic, payload) => {
      const [, deviceCode, kind] = TOPIC.exec(topic) ?? [];
      if (deviceCode) void handle(deviceCode, kind as InboundKind, payload);
    });
  }

  /** Resolves when the broker has the message, which is never while there is no broker. */
  async publish(
    deviceCode: string,
    { kind, payload }: DeviceMessage,
  ): Promise<void> {
    await this.client?.publishAsync(
      `memora/capture/${deviceCode}/${kind}`,
      JSON.stringify(payload),
      { qos: 1, retain: false },
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client?.endAsync();
  }
}
