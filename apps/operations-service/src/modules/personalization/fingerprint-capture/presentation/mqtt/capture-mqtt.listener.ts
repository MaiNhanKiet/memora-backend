import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  CAPTURE_MESSAGE_SOURCE,
  type CaptureMessageSource,
} from '../../application/capture-device.gateway';
import {
  CaptureDeviceInbound,
  type CaptureInboundOutcome,
} from '../../application/capture-device-inbound';
import { parseCaptureTopic } from './capture-mqtt.messages';

/**
 * Thin MQTT adapter (PERSO-007): parse the topic, hand the message to the shared inbound
 * service. Messages from unregistered devices and unparseable messages are dropped with
 * a log line that never contains the payload.
 */
@Injectable()
export class CaptureMqttListener implements OnModuleInit {
  private readonly logger = new Logger(CaptureMqttListener.name);

  constructor(
    @Inject(CAPTURE_MESSAGE_SOURCE)
    private readonly source: CaptureMessageSource,
    private readonly inbound: CaptureDeviceInbound,
  ) {}

  onModuleInit(): void {
    this.source.start((topic, payload) => this.handle(topic, payload));
  }

  async handle(topic: string, payload: Buffer): Promise<void> {
    const parsed = parseCaptureTopic(topic);
    if (parsed === undefined) {
      this.logger.warn('Dropped a message on an unexpected topic');
      return;
    }

    if (parsed.kind === 'status') {
      this.logOutcome(
        parsed.deviceCode,
        await this.inbound.status(parsed.deviceCode, payload),
      );
      return;
    }

    if (parsed.kind === 'hello') {
      try {
        this.logOutcome(
          parsed.deviceCode,
          await this.inbound.hello(parsed.deviceCode, 'MQTT'),
        );
      } catch (error) {
        this.logger.error(
          `Hello from ${parsed.deviceCode} failed: ${describe(error)}`,
        );
      }
      return;
    }

    this.logOutcome(
      parsed.deviceCode,
      await this.inbound.attempt(parsed.deviceCode, payload, 'MQTT'),
    );
  }

  private logOutcome(deviceCode: string, outcome: CaptureInboundOutcome): void {
    if (outcome === 'UNREGISTERED') {
      this.logger.warn(
        `Dropped a message from unregistered device ${deviceCode}`,
      );
    } else if (outcome === 'UNPARSEABLE') {
      this.logger.warn(`Dropped an unparseable attempt from ${deviceCode}`);
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
