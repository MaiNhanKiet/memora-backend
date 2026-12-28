import { Inject, Injectable } from '@nestjs/common';
import type { CaptureDeviceTransport } from '@app/contracts';
import { statusAt } from '../domain/capture-session';
import {
  errorMessage,
  readAttempt,
  readFirmwareVersion,
  startMessage,
} from '../domain/device-message';
import { readStatus } from '../domain/device-presence';
import { CAPTURE_CONFIG, type CaptureConfig } from './capture-config';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';
import { DEVICE_CHANNEL, type DeviceChannel } from './device-channel.port';
import {
  DEVICE_PRESENCES,
  type DevicePresences,
} from './device-presences.port';
import { RecordAttemptUseCase } from './record-attempt.use-case';

/** UNPARSEABLE: the message does not say to which session it belongs, so nobody is answered. */
export type InboundOutcome = 'HANDLED' | 'UNREGISTERED' | 'UNPARSEABLE';

/**
 * What a device says, over MQTT or through a browser: both ways do exactly the same. The device code
 * comes from the topic or the path, never from the message. Answers leave over `DeviceChannel`.
 */
@Injectable()
export class DeviceInbound {
  constructor(
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(DEVICE_CHANNEL) private readonly device: DeviceChannel,
    @Inject(DEVICE_PRESENCES) private readonly presences: DevicePresences,
    private readonly attempts: RecordAttemptUseCase,
  ) {}

  isRegistered(deviceCode: string): boolean {
    return this.config.devices.some((item) => item.deviceCode === deviceCode);
  }

  /** After a start or a reconnect: the device may have missed its open session. */
  async hello(
    deviceCode: string,
    transport: CaptureDeviceTransport,
    firmwareVersion?: string,
  ): Promise<InboundOutcome> {
    if (!this.isRegistered(deviceCode)) return 'UNREGISTERED';
    await this.presences.seen(
      deviceCode,
      transport,
      readFirmwareVersion(firmwareVersion),
    );
    const [session] = await this.sessions.ofDevices([deviceCode]);
    if (session && statusAt(session, Date.now()) !== 'EXPIRED') {
      await this.device.send(
        deviceCode,
        startMessage(session, { isRepeated: true }),
      );
    }
    return 'HANDLED';
  }

  async attempt(
    deviceCode: string,
    payload: Buffer,
    transport: CaptureDeviceTransport,
  ): Promise<InboundOutcome> {
    if (!this.isRegistered(deviceCode)) return 'UNREGISTERED';
    await this.presences.seen(deviceCode, transport);
    const message = readAttempt(payload);
    if (!message) return 'UNPARSEABLE';
    const answers = message.isValid
      ? await this.attempts.run(deviceCode, message)
      : [errorMessage(message, 'INVALID_MESSAGE')];
    for (const answer of answers) await this.device.send(deviceCode, answer);
    return 'HANDLED';
  }

  /** The retained MQTT status. */
  async status(deviceCode: string, payload: Buffer): Promise<InboundOutcome> {
    if (!this.isRegistered(deviceCode)) return 'UNREGISTERED';
    const status = readStatus(payload);
    if (!status) return 'UNPARSEABLE';
    await this.presences.status(deviceCode, status);
    return 'HANDLED';
  }
}
