import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CAPTURE_MAX_ATTEMPTS,
  type CaptureSession,
  type NextCaptureAttemptRequest,
} from '@app/contracts';
import {
  CAPTURE_SESSION_LOCK,
  type CaptureSessionLock,
} from './capture-session-lock';
import { CaptureCommandLog } from './capture-command-log';
import { CloseCaptureSessionUseCase } from './close-capture-session.use-case';
import { isAwaitingSample } from './pending-command';
import {
  CAPTURE_DEVICE_GATEWAY,
  type CaptureDeviceGateway,
} from './capture-device.gateway';
import {
  CAPTURE_CONFIG,
  expiryWindow,
  type CaptureConfig,
} from './capture.config';
import { captureErrors, CaptureReason } from './capture.errors';
import { toCaptureSession } from './capture.mapper';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from './capture.repository';
import { isOpenStatus } from './evaluate-session-for-attempt';
import { optionalRequestId, requireUuid } from './capture.validation';

/**
 * PERSO-028. The staff asks the device for another scan. Nothing is stored; after the
 * checks a `next` command is published. A publish failure is logged and reported as
 * `commandDelivered: false`, not thrown: the session state is still valid.
 */
@Injectable()
export class NextCaptureAttemptUseCase {
  private readonly logger = new Logger(NextCaptureAttemptUseCase.name);

  constructor(
    @Inject(CAPTURE_REPOSITORY) private readonly sessions: CaptureRepository,
    @Inject(CAPTURE_DEVICE_GATEWAY)
    private readonly device: CaptureDeviceGateway,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    private readonly log: CaptureCommandLog,
    private readonly closeSession: CloseCaptureSessionUseCase,
    @Inject(CAPTURE_SESSION_LOCK) private readonly lock: CaptureSessionLock,
  ) {}

  async execute(request: NextCaptureAttemptRequest): Promise<CaptureSession> {
    requireUserActor(parseVerifiedActor(request.actor));
    const sessionId = requireUuid(
      request.sessionId,
      CaptureReason.INVALID_SESSION_ID,
    );

    const requestId = optionalRequestId(request.requestId);

    // FP-03b: replay lookup, pending check and publish (which writes the command log) run
    // under one per-session lock, so a second request sees the first one's command.
    return this.lock.runExclusive(sessionId, () =>
      this.requestNext(sessionId, requestId),
    );
  }

  private async requestNext(
    sessionId: string,
    requestId: string | undefined,
  ): Promise<CaptureSession> {
    const session = await this.sessions.findSession(
      sessionId,
      expiryWindow(this.config, new Date()),
    );
    if (session === undefined) {
      throw captureErrors.notFound(CaptureReason.SESSION_NOT_FOUND);
    }
    if (requestId !== undefined) {
      // FP-03: the same key and session answers with the session, publishing nothing.
      const earlier = await this.log.findByRequestId(requestId);
      if (earlier !== undefined) {
        if (earlier.sessionId !== sessionId || earlier.type !== 'next') {
          throw captureErrors.alreadyExists(CaptureReason.REQUEST_ID_IN_USE);
        }
        const pending = (await this.log.pendingFor([session])).get(session.id);
        return {
          ...toCaptureSession(session, this.config, pending),
          commandDelivered: true,
        };
      }
    }
    if (session.status === 'EXPIRED') {
      throw captureErrors.precondition(CaptureReason.SESSION_EXPIRED);
    }
    if (!isOpenStatus(session.status)) {
      throw captureErrors.precondition(CaptureReason.SESSION_NOT_OPEN);
    }
    if (session.attempts.some((attempt) => attempt.result === 'ACCEPTED')) {
      throw captureErrors.precondition(CaptureReason.ATTEMPT_ALREADY_ACCEPTED);
    }
    if (session.attempts.length >= CAPTURE_MAX_ATTEMPTS) {
      throw captureErrors.precondition(CaptureReason.MAX_ATTEMPTS_REACHED);
    }
    // FP-02: no new scan command once the consent is no longer ACCEPTED; the session is cancelled.
    const consent = await this.sessions.findConsent(session.consentId);
    if (consent?.status !== 'ACCEPTED') {
      try {
        await this.closeSession.cancelOnConsentNotAccepted(sessionId);
      } catch (error) {
        this.logger.error(
          `Session ${sessionId} of a non-accepted consent was not cancelled: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
      throw captureErrors.precondition(CaptureReason.CONSENT_REVOKED);
    }
    // FP-03: the device still owes a sample for the previous command.
    if (isAwaitingSample(await this.log.pendingOf(session))) {
      throw captureErrors.precondition(CaptureReason.ATTEMPT_PENDING);
    }

    const attemptNo = session.attempts.length + 1;
    let commandDelivered = true;
    try {
      await this.device.publishNext(session.deviceCode, {
        type: 'next',
        sessionId,
        attemptNo,
        ...(requestId === undefined ? {} : { requestId }),
      });
    } catch (error) {
      commandDelivered = false;
      this.logger.error(
        `Next for session ${sessionId} was not published: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    const pending = (await this.log.pendingFor([session])).get(session.id);
    return {
      ...toCaptureSession(session, this.config, pending),
      commandDelivered,
    };
  }
}
