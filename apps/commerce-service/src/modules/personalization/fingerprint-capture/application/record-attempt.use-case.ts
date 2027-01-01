import { Inject, Injectable, Logger } from '@nestjs/common';
import { PRINT_CAPTURE_REASONS } from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { CaptureRefusal } from '../domain/capture-refusal';
import {
  addAttempt,
  checkAttempt,
  type CaptureAttempt,
  type CaptureSession,
} from '../domain/capture-session';
import {
  endMessage,
  errorMessage,
  readImage,
  recordedMessage,
  type DeviceAttempt,
  type DeviceMessage,
} from '../domain/device-message';
import { AttemptImages } from './attempt-images';
import { CAPTURE_CONFIG, type CaptureConfig } from './capture-config';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';

/** One print of a device. The same message again is answered again and recorded once. */
@Injectable()
export class RecordAttemptUseCase {
  private readonly logger = new Logger(RecordAttemptUseCase.name);

  constructor(
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    private readonly images: AttemptImages,
  ) {}

  /** What the device has to hear, in this order. Never rejects: it waits for an answer. */
  async run(
    deviceCode: string,
    message: DeviceAttempt,
  ): Promise<DeviceMessage[]> {
    try {
      return await this.record(deviceCode, message);
    } catch (error: unknown) {
      if (error instanceof CaptureRefusal) {
        return [errorMessage(message, error.code)];
      }
      this.logger.error(
        `An attempt of session ${message.sessionId} failed (${codeOf(error)})`,
      );
      return [errorMessage(message, 'INTERNAL_ERROR')];
    }
  }

  private async record(
    deviceCode: string,
    message: DeviceAttempt,
  ): Promise<DeviceMessage[]> {
    const { sessionId, nonce } = message;
    const sender = { deviceCode, nonce };
    const session = await this.sessions.find(sessionId);
    if (!session) {
      throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_NOT_FOUND);
    }
    const known = checkAttempt(session, sender, Date.now());
    if (known) return [recordedMessage(session, known)];

    const image = readImage(message);
    const imageAssetId = image && (await this.images.store(session, image));
    const attempt = this.toAttempt(message, imageAssetId);
    const { before, after } = await this.add(session.id, sender, attempt);
    const recorded = after.attempts.find((item) => item.nonce === nonce);
    if (!recorded) throw new Error('The attempt is not in its session');
    const isFailed = before !== after && after.status === 'FAILED';
    return [
      recordedMessage(after, recorded),
      ...(isFailed ? [endMessage(after.id, 'FAILED')] : []),
    ];
  }

  /**
   * Checks again, with the newest state. The image is deleted when somebody was faster. After any
   * other error nobody knows whether the session has it: then the sweep decides.
   */
  private async add(
    sessionId: string,
    sender: { readonly deviceCode: string; readonly nonce: string },
    attempt: Omit<CaptureAttempt, 'attemptNo'>,
  ): Promise<{ before: CaptureSession; after: CaptureSession }> {
    const unused = attempt.imageAssetId ? [attempt.imageAssetId] : [];
    try {
      const change = await this.sessions.change(sessionId, (current) =>
        checkAttempt(current, sender, Date.now())
          ? undefined
          : addAttempt(current, attempt),
      );
      if (change.before === change.after) void this.images.discard(unused);
      return change;
    } catch (error: unknown) {
      if (error instanceof CaptureRefusal) void this.images.discard(unused);
      throw error;
    }
  }

  private toAttempt(
    { nonce, qualityScore }: DeviceAttempt,
    imageAssetId: string | undefined,
  ): Omit<CaptureAttempt, 'attemptNo'> {
    const attemptedAt = Date.now();
    return imageAssetId === undefined
      ? {
          nonce,
          attemptedAt,
          result: 'REJECTED',
          failureReason: 'CAPTURE_FAILED',
        }
      : {
          nonce,
          attemptedAt,
          result: 'PENDING_REVIEW',
          qualityScore,
          qualityThreshold: this.config.qualityThreshold,
          imageAssetId,
        };
  }
}
