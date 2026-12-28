import type { CapturePendingCommand } from '@app/contracts';
import type { SessionCommandRecord } from './capture-device-outbox';
import type { CaptureSessionRecord } from './capture.repository';
import { isOpenStatus } from './evaluate-session-for-attempt';

/** A device command of a session as the command log recorded it. */
export interface LoggedCommand {
  readonly type: 'start' | 'next';
  readonly attemptNo: number;
  readonly issuedAt: Date;
  readonly requestId: string | undefined;
}

/** Reads the `start` / `next` rows; `end` rows and malformed payloads are ignored. */
export function loggedCommands(
  rows: readonly SessionCommandRecord[],
): LoggedCommand[] {
  const commands: LoggedCommand[] = [];
  let startSeen = false;
  for (const row of rows) {
    const payload = asRecord(row.payload);
    const requestId =
      typeof payload.requestId === 'string' ? payload.requestId : undefined;
    if (payload.type === 'start') {
      // The device hello re-sends `start`; only the first one issued attempt 1.
      if (!startSeen) {
        startSeen = true;
        commands.push({
          type: 'start',
          attemptNo: 1,
          issuedAt: row.createdAt,
          requestId,
        });
      }
    } else if (
      payload.type === 'next' &&
      typeof payload.attemptNo === 'number'
    ) {
      commands.push({
        type: 'next',
        attemptNo: payload.attemptNo,
        issuedAt: row.createdAt,
        requestId,
      });
    }
  }
  return commands;
}

/**
 * The newest command of an open session and where it stands: PUBLISHED until a sample with
 * that attempt number is stored, then SAMPLE_RECEIVED. DELIVERED is never produced: the device
 * sends no acknowledgement of a command (only `hello` on connect and the attempt itself).
 * Undefined for a closed session or when the command log has no entry.
 */
export function derivePendingCommand(
  session: CaptureSessionRecord,
  rows: readonly SessionCommandRecord[],
): CapturePendingCommand | undefined {
  if (!isOpenStatus(session.status)) {
    return undefined;
  }
  const commands = loggedCommands(rows);
  const latest = commands.reduce<LoggedCommand | undefined>(
    (best, command) =>
      best === undefined || command.attemptNo >= best.attemptNo
        ? command
        : best,
    undefined,
  );
  if (latest === undefined) {
    return undefined;
  }
  const sampleReceived = session.attempts.some(
    (attempt) => attempt.attemptNo === latest.attemptNo,
  );
  return {
    attemptNo: latest.attemptNo,
    status: sampleReceived ? 'SAMPLE_RECEIVED' : 'PUBLISHED',
    issuedAt: latest.issuedAt.toISOString(),
  };
}

export function isAwaitingSample(
  pending: CapturePendingCommand | undefined,
): boolean {
  return pending?.status === 'PUBLISHED' || pending?.status === 'DELIVERED';
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
