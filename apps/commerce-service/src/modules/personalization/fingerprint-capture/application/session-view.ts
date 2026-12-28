import { CAPTURE_MAX_ATTEMPTS, type PrintSession } from '@app/contracts';
import {
  pendingCommand,
  statusAt,
  suggestionOf,
  type CaptureSession,
} from '../domain/capture-session';

/** Never the image files, the nonces, the customer or the staff. */
export function toPrintSession(
  session: CaptureSession,
  now: number,
): PrintSession {
  const command = pendingCommand(session, now);
  return {
    sessionId: session.id,
    orderId: session.orderId,
    engravings: session.engravings.map((place) => ({ ...place })),
    deviceCode: session.deviceCode,
    status: statusAt(session, now),
    maxAttempts: CAPTURE_MAX_ATTEMPTS,
    attempts: session.attempts.map((attempt) => ({
      attemptNo: attempt.attemptNo,
      result: attempt.result,
      qualityScore: attempt.qualityScore,
      suggestion: suggestionOf(attempt),
      failureReason: attempt.failureReason,
      attemptedAt: toIso(attempt.attemptedAt),
    })),
    pendingCommand: command && {
      attemptNo: command.attemptNo,
      status: command.status,
      issuedAt: toIso(command.issuedAt),
    },
    consentVersion: session.consentVersion,
    createdAt: toIso(session.createdAt),
    expiresAt: toIso(session.expiresAt),
    sourceId: session.sourceId,
  };
}

export function toIso(time: number): string {
  return new Date(time).toISOString();
}
