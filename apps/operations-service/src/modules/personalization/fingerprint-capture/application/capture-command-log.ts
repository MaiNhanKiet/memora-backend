import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CapturePendingCommand } from '@app/contracts';
import {
  CAPTURE_DEVICE_OUTBOX,
  type CaptureDeviceOutbox,
} from './capture-device-outbox';
import { derivePendingCommand, loggedCommands } from './pending-command';
import type { CaptureSessionRecord } from './capture.repository';

/** A command found again by its idempotency key. */
export interface CommandByRequestId {
  readonly sessionId: string;
  readonly type: 'start' | 'next';
  readonly attemptNo: number;
}

/**
 * Read side of the device command log (the `commands` rows of the USB outbox, written for
 * every start / next, MQTT or not). It carries the request id of PERSO-005 / PERSO-028 and is
 * the source of `pendingCommand`. No new table: rows live as long as the outbox retention
 * (at least 24 h and longer than a session), so a replay after that is a new request.
 */
@Injectable()
export class CaptureCommandLog {
  private readonly logger = new Logger(CaptureCommandLog.name);

  constructor(
    @Inject(CAPTURE_DEVICE_OUTBOX) private readonly outbox: CaptureDeviceOutbox,
  ) {}

  /** Read paths: a failing log omits `pendingCommand` instead of failing the read. */
  async pendingFor(
    sessions: readonly CaptureSessionRecord[],
  ): Promise<Map<string, CapturePendingCommand>> {
    const result = new Map<string, CapturePendingCommand>();
    const open = sessions.filter(
      (session) =>
        session.status === 'CREATED' || session.status === 'IN_PROGRESS',
    );
    if (open.length === 0) {
      return result;
    }
    try {
      const rows = await this.outbox.listCommandsForSessions(
        open.map((session) => session.id),
      );
      for (const session of open) {
        const pending = derivePendingCommand(
          session,
          rows.filter((row) => row.sessionId === session.id),
        );
        if (pending !== undefined) {
          result.set(session.id, pending);
        }
      }
    } catch (error) {
      this.logger.warn(
        `Command log could not be read: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
    return result;
  }

  /** Decision path (ATTEMPT_PENDING): errors propagate. */
  async pendingOf(
    session: CaptureSessionRecord,
  ): Promise<CapturePendingCommand | undefined> {
    const rows = await this.outbox.listCommandsForSessions([session.id]);
    return derivePendingCommand(session, rows);
  }

  async findByRequestId(
    requestId: string,
  ): Promise<CommandByRequestId | undefined> {
    const row = await this.outbox.findCommandByRequestId(requestId);
    if (row === undefined) {
      return undefined;
    }
    const [command] = loggedCommands([row]);
    return {
      sessionId: row.sessionId.toLowerCase(),
      type: command?.type ?? 'start',
      attemptNo: command?.attemptNo ?? 1,
    };
  }
}
