import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CaptureSessionsOnConsentRevoked } from '../../consent/application/capture-sessions-on-consent-revoked.port';
import { CloseCaptureSessionUseCase } from './close-capture-session.use-case';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from './capture.repository';

/**
 * Implements the consent-side port: every session still open for the revoked consent is
 * cancelled like PERSO-029 (pending images deleted, `end` command to the device). One failing
 * session does not stop the others.
 */
@Injectable()
export class CancelCaptureSessionsOnConsentRevokedUseCase implements CaptureSessionsOnConsentRevoked {
  private readonly logger = new Logger(
    CancelCaptureSessionsOnConsentRevokedUseCase.name,
  );

  constructor(
    @Inject(CAPTURE_REPOSITORY) private readonly sessions: CaptureRepository,
    private readonly closeSession: CloseCaptureSessionUseCase,
  ) {}

  async cancelOpenSessions(input: {
    consentId: string;
    revokedByCustomerIdentityId: string;
  }): Promise<void> {
    const sessionIds = await this.sessions.findOpenSessionIdsForConsent(
      input.consentId,
    );
    for (const sessionId of sessionIds) {
      try {
        await this.closeSession.cancelOnConsentRevoked(
          sessionId,
          input.revokedByCustomerIdentityId,
        );
      } catch (error: unknown) {
        this.logger.error(
          `Session ${sessionId} of revoked consent ${input.consentId} was not cancelled: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
  }
}
