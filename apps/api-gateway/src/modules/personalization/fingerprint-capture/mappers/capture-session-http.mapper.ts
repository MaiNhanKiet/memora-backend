import type { PrintSession } from '@app/contracts';
import type { CaptureSessionResponseDto } from '../dto/capture-session.response.dto';

export function toCaptureSessionResponse(
  session: PrintSession,
): CaptureSessionResponseDto {
  const { pendingCommand } = session;
  return {
    sessionId: session.sessionId,
    orderId: session.orderId,
    engravings: (session.engravings ?? []).map(({ ringItemId, zoneCode }) => ({
      ringItemId,
      zoneCode,
    })),
    deviceCode: session.deviceCode,
    status: session.status,
    maxAttempts: session.maxAttempts,
    attempts: (session.attempts ?? []).map((attempt) => ({
      attemptNo: attempt.attemptNo,
      result: attempt.result,
      qualityScore: attempt.qualityScore ?? null,
      attemptedAt: attempt.attemptedAt,
      suggestion: attempt.suggestion ?? null,
      failureReason: attempt.failureReason ?? null,
    })),
    pendingCommand: pendingCommand
      ? {
          attemptNo: pendingCommand.attemptNo,
          status: pendingCommand.status,
          issuedAt: pendingCommand.issuedAt,
        }
      : null,
    consentVersion: session.consentVersion,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    sourceId: session.sourceId ?? null,
  };
}
