import {
  CAPTURE_MAX_ATTEMPTS,
  PRINT_CAPTURE_REASONS,
  type CaptureSessionStatus,
  type CaptureSuggestion,
  type PrintAttemptResult,
  type PrintFailureReason,
} from '@app/contracts';
import type { PrintPlace } from '../../shared/domain/open-print';
import { CaptureRefusal } from './capture-refusal';

/** Longer than cleaning, drawing and storing a print. A crash in between frees the session then. */
const CLAIM_MS = 120_000;

export interface CaptureAttempt {
  readonly attemptNo: number;
  /** Of the device: the same one again is the same message. */
  readonly nonce: string;
  readonly result: PrintAttemptResult;
  readonly failureReason?: PrintFailureReason;
  /** Absent: the device could not read the finger. */
  readonly qualityScore?: number;
  readonly qualityThreshold?: number;
  /** Only while the staff can still accept it. */
  readonly imageAssetId?: string;
  /** All times are milliseconds since 1970. */
  readonly attemptedAt: number;
}

/** The device was asked for this attempt. */
export interface CaptureCommand {
  readonly attemptNo: number;
  readonly issuedAt: number;
  readonly requestId?: string;
}

/** Kept in Redis as JSON. EXPIRED is never stored: `statusAt` says it. */
export interface CaptureSession {
  readonly id: string;
  readonly requestId: string;
  readonly orderId: string;
  readonly customerId: string;
  readonly engravings: readonly PrintPlace[];
  readonly deviceCode: string;
  readonly staffUserId: string;
  readonly consentVersion: string;
  readonly status: Exclude<CaptureSessionStatus, 'EXPIRED'>;
  /** The customer agreed at this time. */
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly attempts: readonly CaptureAttempt[];
  readonly commands: readonly CaptureCommand[];
  /** Somebody stores a print of this session until then. */
  readonly claim?: { readonly by: string; readonly until: number };
  readonly sourceId?: string;
}

export function isOver({ status }: CaptureSession): boolean {
  return status !== 'CREATED' && status !== 'IN_PROGRESS';
}

export function statusAt(
  session: CaptureSession,
  now: number,
): CaptureSessionStatus {
  return !isOver(session) && now >= session.expiresAt
    ? 'EXPIRED'
    : session.status;
}

/** PASS or LOW_QUALITY is only an advice: the staff looks at the image and decides. */
export function suggestionOf({
  result,
  qualityScore,
  qualityThreshold,
}: CaptureAttempt): CaptureSuggestion | undefined {
  if (
    result !== 'PENDING_REVIEW' ||
    qualityScore === undefined ||
    qualityThreshold === undefined
  ) {
    return undefined;
  }
  return qualityScore >= qualityThreshold ? 'PASS' : 'LOW_QUALITY';
}

/** The last command, and whether the device has answered it. Undefined when the session is over. */
export function pendingCommand(session: CaptureSession, now: number) {
  const command = session.commands.at(-1);
  const status = statusAt(session, now);
  if (!command || (status !== 'CREATED' && status !== 'IN_PROGRESS')) {
    return undefined;
  }
  const { attemptNo, issuedAt } = command;
  const isAnswered = session.attempts.some(
    (attempt) => attempt.attemptNo === attemptNo,
  );
  return {
    attemptNo,
    issuedAt,
    status: isAnswered ? ('SAMPLE_RECEIVED' as const) : ('PUBLISHED' as const),
  };
}

/**
 * Whether a device may add an attempt. Gives the recorded one when the message came before. The
 * order matters: a device that does not have the session learns nothing about it, and a repeated
 * message is answered even after the session went on.
 */
export function checkAttempt(
  session: CaptureSession,
  {
    deviceCode,
    nonce,
  }: { readonly deviceCode: string; readonly nonce: string },
  now: number,
): CaptureAttempt | undefined {
  if (session.deviceCode !== deviceCode) {
    throw new CaptureRefusal('DEVICE_MISMATCH');
  }
  const recorded = session.attempts.find((attempt) => attempt.nonce === nonce);
  if (recorded) return recorded;
  const status = statusAt(session, now);
  if (status === 'EXPIRED') {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_EXPIRED);
  }
  if (
    status === 'FAILED' ||
    (!isOver(session) && session.attempts.length >= CAPTURE_MAX_ATTEMPTS)
  ) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.MAX_ATTEMPTS_REACHED);
  }
  if (isOver(session)) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_NOT_OPEN);
  }
  return undefined;
}

/** After `checkAttempt`. Several attempts may wait for the decision at the same time. */
export function addAttempt(
  session: CaptureSession,
  attempt: Omit<CaptureAttempt, 'attemptNo'>,
): CaptureSession {
  const attemptNo = session.attempts.length + 1;
  return settle({
    ...session,
    status: 'IN_PROGRESS',
    attempts: [...session.attempts, { ...attempt, attemptNo }],
  });
}

export function rejectAttempt(
  session: CaptureSession,
  attemptNo: number,
  now: number,
): CaptureSession {
  requireFree(session, now);
  requireReviewable(session, attemptNo);
  return settle({
    ...session,
    attempts: session.attempts.map((attempt) =>
      attempt.attemptNo === attemptNo
        ? refused(attempt, 'STAFF_REJECTED')
        : attempt,
    ),
  });
}

/** Undefined: this request has asked already. */
export function askNext(
  session: CaptureSession,
  requestId: string | undefined,
  now: number,
): CaptureSession | undefined {
  if (requestId !== undefined) {
    if (session.requestId === requestId) {
      throw new CaptureRefusal(PRINT_CAPTURE_REASONS.REQUEST_ID_IN_USE);
    }
    if (session.commands.some((command) => command.requestId === requestId)) {
      return undefined;
    }
  }
  requireFree(session, now);
  if (session.attempts.length >= CAPTURE_MAX_ATTEMPTS) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.MAX_ATTEMPTS_REACHED);
  }
  if (pendingCommand(session, now)?.status === 'PUBLISHED') {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.ATTEMPT_PENDING);
  }
  const attemptNo = session.attempts.length + 1;
  return {
    ...session,
    commands: [...session.commands, { attemptNo, issuedAt: now, requestId }],
  };
}

/** The command never left, so the staff can ask again. */
export function forgetCommand(
  session: CaptureSession,
  attemptNo: number,
): CaptureSession {
  return {
    ...session,
    commands: session.commands.filter(
      (command) => command.attemptNo !== attemptNo,
    ),
  };
}

/** Undefined: it is closed already. */
export function closeSession(
  session: CaptureSession,
  now: number,
): CaptureSession | undefined {
  if (session.status === 'CANCELLED') return undefined;
  requireFree(session, now);
  return {
    ...session,
    status: 'CANCELLED',
    attempts: session.attempts.map((attempt) =>
      attempt.result === 'PENDING_REVIEW'
        ? refused(attempt, 'NOT_SELECTED')
        : attempt,
    ),
  };
}

/** Undefined: this attempt was accepted before. Otherwise only `by` may finish or free the session. */
export function claimSession(
  session: CaptureSession,
  { attemptNo, by }: { readonly attemptNo: number; readonly by: string },
  now: number,
): CaptureSession | undefined {
  if (session.status === 'COMPLETED') {
    const accepted = session.attempts.find(
      ({ result }) => result === 'ACCEPTED',
    );
    if (accepted?.attemptNo === attemptNo) return undefined;
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.ATTEMPT_ALREADY_ACCEPTED);
  }
  requireFree(session, now);
  requireReviewable(session, attemptNo);
  return { ...session, claim: { by, until: now + CLAIM_MS } };
}

/** Before the print is written down: refuses when the claim took too long and somebody went on. */
export function renewClaim(
  session: CaptureSession,
  by: string,
  now: number,
): CaptureSession {
  if (session.claim?.by !== by) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_NOT_OPEN);
  }
  return { ...session, claim: { by, until: now + CLAIM_MS } };
}

export function freeClaim(session: CaptureSession, by: string): CaptureSession {
  return session.claim?.by === by ? { ...session, claim: undefined } : session;
}

export function finishSession(
  session: CaptureSession,
  {
    attemptNo,
    sourceId,
  }: { readonly attemptNo: number; readonly sourceId: string },
): CaptureSession {
  return {
    ...session,
    status: 'COMPLETED',
    sourceId,
    claim: undefined,
    attempts: session.attempts.map((attempt) => {
      if (attempt.attemptNo === attemptNo) {
        // From now on the image belongs to the source.
        return { ...attempt, result: 'ACCEPTED', imageAssetId: undefined };
      }
      return attempt.result === 'PENDING_REVIEW'
        ? refused(attempt, 'NOT_SELECTED')
        : attempt;
    }),
  };
}

export function requireReviewable(
  session: CaptureSession,
  attemptNo: number,
): CaptureAttempt & { readonly imageAssetId: string } {
  const attempt = session.attempts.find((item) => item.attemptNo === attemptNo);
  if (!attempt) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.ATTEMPT_NOT_FOUND);
  }
  const { imageAssetId } = attempt;
  if (attempt.result !== 'PENDING_REVIEW' || imageAssetId === undefined) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.ATTEMPT_NOT_REVIEWABLE);
  }
  return { ...attempt, imageAssetId };
}

export function requireOpen(session: CaptureSession, now: number): void {
  if (isOver(session)) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_NOT_OPEN);
  }
  if (statusAt(session, now) === 'EXPIRED') {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_EXPIRED);
  }
}

/** Images that were for the staff in `before` and are not any more. */
export function droppedImages(
  before: CaptureSession,
  after: CaptureSession,
): string[] {
  const kept = new Set(after.attempts.map(({ imageAssetId }) => imageAssetId));
  const accepted = after.attempts.find(({ result }) => result === 'ACCEPTED');
  return before.attempts.flatMap(({ attemptNo, imageAssetId }) =>
    imageAssetId === undefined ||
    kept.has(imageAssetId) ||
    attemptNo === accepted?.attemptNo
      ? []
      : [imageAssetId],
  );
}

function requireFree(session: CaptureSession, now: number): void {
  requireOpen(session, now);
  if (session.claim && session.claim.until > now) {
    throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_BUSY);
  }
}

/** Three attempts and none that could still be accepted: it has failed. */
function settle(session: CaptureSession): CaptureSession {
  const isUsedUp =
    session.attempts.length >= CAPTURE_MAX_ATTEMPTS &&
    !session.attempts.some(({ result }) => result === 'PENDING_REVIEW');
  return isUsedUp ? { ...session, status: 'FAILED' } : session;
}

function refused(
  attempt: CaptureAttempt,
  failureReason: PrintFailureReason,
): CaptureAttempt {
  return {
    ...attempt,
    result: 'REJECTED',
    failureReason,
    imageAssetId: undefined,
  };
}
