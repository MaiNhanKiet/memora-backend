import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CAPTURE_DEVICE_GATEWAY,
  type CaptureDeviceGateway,
} from './capture-device.gateway';
import { CAPTURE_CONFIG, type CaptureConfig } from './capture.config';
import { parseAttemptPayload } from './device-attempt-payload';
import { HandleDeviceHelloUseCase } from './handle-device-hello.use-case';
import {
  RecordCaptureAttemptUseCase,
  type RecordAttemptReply,
} from './record-capture-attempt.use-case';

/**
 * - HANDLED: processed; any answer went to the device channel.
 * - UNREGISTERED: the device code is not in OPERATIONS_CAPTURE_DEVICE_CODES.
 * - UNPARSEABLE: no usable sessionId/nonce, so the device gets no answer.
 */
export type CaptureInboundOutcome = 'HANDLED' | 'UNREGISTERED' | 'UNPARSEABLE';

/**
 * Device to Operations messages (PERSO-007), shared by the MQTT listener and the USB
 * bridge (PERSO-044/045) so both paths run the same checks and use cases. `deviceCode`
 * comes from the topic or the bridge path, never from the payload.
 */
@Injectable()
export class CaptureDeviceInbound {
  private readonly logger = new Logger(CaptureDeviceInbound.name);

  constructor(
    @Inject(CAPTURE_DEVICE_GATEWAY)
    private readonly device: CaptureDeviceGateway,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    private readonly recordAttempt: RecordCaptureAttemptUseCase,
    private readonly helloUseCase: HandleDeviceHelloUseCase,
  ) {}

  isRegistered(deviceCode: string): boolean {
    return this.config.allowedDeviceCodes.has(deviceCode);
  }

  /** Re-sends the start command of the device's open session, if any. */
  async hello(deviceCode: string): Promise<CaptureInboundOutcome> {
    if (!this.isRegistered(deviceCode)) {
      return 'UNREGISTERED';
    }
    await this.helloUseCase.execute(deviceCode);
    return 'HANDLED';
  }

  /** Records one attempt, then sends `result` and, when the session ended, `end` (in that order). */
  async attempt(
    deviceCode: string,
    payload: Buffer,
  ): Promise<CaptureInboundOutcome> {
    if (!this.isRegistered(deviceCode)) {
      return 'UNREGISTERED';
    }
    const attempt = parseAttemptPayload(deviceCode, payload);
    if (attempt.kind === 'DROP') {
      return 'UNPARSEABLE';
    }
    const reply: RecordAttemptReply =
      attempt.kind === 'INVALID'
        ? {
            result: {
              sessionId: attempt.sessionId,
              nonce: attempt.nonce,
              ok: false,
              error: 'INVALID_MESSAGE',
            },
          }
        : await this.recordAttempt.execute(attempt.message);
    try {
      await this.device.publishResult(deviceCode, reply.result);
    } catch (error) {
      this.logger.error(
        `Result for session ${reply.result.sessionId} was not published: ${describe(error)}`,
      );
    }
    if (reply.end !== undefined) {
      try {
        await this.device.publishEnd(deviceCode, reply.end);
      } catch (error) {
        this.logger.error(
          `End for session ${reply.end.sessionId} was not published: ${describe(error)}`,
        );
      }
    }
    return 'HANDLED';
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
