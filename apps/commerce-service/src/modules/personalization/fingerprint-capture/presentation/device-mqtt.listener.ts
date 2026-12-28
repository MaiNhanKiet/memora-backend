import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import {
  DEVICE_SOURCE,
  type DeviceSource,
  type InboundKind,
} from '../application/device-channel.port';
import { DeviceInbound } from '../application/device-inbound';

/** The devices that reach the broker. Nobody waits for an answer here, so problems are logged. */
@Injectable()
export class DeviceMqttListener implements OnApplicationBootstrap {
  private readonly logger = new Logger(DeviceMqttListener.name);

  constructor(
    @Inject(DEVICE_SOURCE) private readonly devices: DeviceSource,
    private readonly inbound: DeviceInbound,
  ) {}

  onApplicationBootstrap(): void {
    this.devices.start((...message) => this.handle(...message));
  }

  async handle(
    deviceCode: string,
    kind: InboundKind,
    payload: Buffer,
  ): Promise<void> {
    try {
      const outcome = await this.pass(deviceCode, kind, payload);
      if (outcome !== 'HANDLED') {
        this.logger.warn(`Dropped ${kind} of ${deviceCode}: ${outcome}`);
      }
    } catch (error: unknown) {
      this.logger.error(`${kind} of ${deviceCode} failed (${codeOf(error)})`);
    }
  }

  private pass(deviceCode: string, kind: InboundKind, payload: Buffer) {
    switch (kind) {
      case 'attempts':
        return this.inbound.attempt(deviceCode, payload, 'MQTT');
      case 'hello':
        return this.inbound.hello(deviceCode, 'MQTT');
      case 'status':
        return this.inbound.status(deviceCode, payload);
    }
  }
}
