import type {
  UnclaimedCaseDecisionCode,
  UnclaimedCaseDisposition,
  UnclaimedCaseState,
} from '@app/contracts';

export const MAX_EXTENSION_DAYS = 30;
export const EXTENSION_REMINDER_DAYS = 3;
const DAY_MS = 86_400_000;

export interface UnclaimedDecisionRecord {
  readonly requestId: string;
  readonly orderId: string;
  readonly decision: UnclaimedCaseDecisionCode;
  readonly reason: string;
  readonly decidedAt: Date;
  readonly decidedByUserId: string;
  readonly extendedUntil?: Date;
  readonly disposition?: UnclaimedCaseDisposition;
  readonly cancellationRequestId?: string;
  readonly cancellationStatus?: string;
}

export interface UnclaimedCaseRecord {
  readonly orderId: string;
  /** When day 30 opened the case (PICKUP_MANAGER_CASE processed_at). */
  readonly openedAt: Date;
  /** Oldest first. */
  readonly decisions: readonly UnclaimedDecisionRecord[];
  readonly cancellationStarted: boolean;
  readonly handedOver: boolean;
  readonly readyEmailSentAt?: string;
}

export function latestDecision(
  record: Pick<UnclaimedCaseRecord, 'decisions'>,
): UnclaimedDecisionRecord | undefined {
  return record.decisions.at(-1);
}

/**
 * A case is CLOSED once the ring was handed over, CANCELLED after a CANCEL decision (or an
 * order cancellation Operations stopped for), EXTENDED while the latest EXTEND deadline is in
 * the future, and OPEN otherwise. An expired extension therefore re-opens the case by time
 * alone. FOLLOW_UP leaves the case OPEN.
 */
export function deriveUnclaimedState(
  record: UnclaimedCaseRecord,
  now: Date,
  options: { readonly ignoreCancellationStarted?: boolean } = {},
): UnclaimedCaseState {
  if (record.handedOver) return 'CLOSED';
  const latest = latestDecision(record);
  if (latest?.decision === 'CANCEL') return 'CANCELLED';
  if (record.cancellationStarted && !options.ignoreCancellationStarted)
    return 'CANCELLED';
  if (
    latest?.decision === 'EXTEND' &&
    latest.extendedUntil &&
    latest.extendedUntil.getTime() > now.getTime()
  )
    return 'EXTENDED';
  return 'OPEN';
}

/** Reminder 3 days before the new deadline; none when the deadline is closer than that. */
export function planExtension(extendedUntil: Date, now: Date) {
  const reminderAt = new Date(
    extendedUntil.getTime() - EXTENSION_REMINDER_DAYS * DAY_MS,
  );
  return {
    reminderAt: reminderAt.getTime() > now.getTime() ? reminderAt : undefined,
    reviewAt: extendedUntil,
  };
}

export function isExtensionDeadlineValid(until: Date, now: Date): boolean {
  return (
    Number.isFinite(until.getTime()) &&
    until.getTime() > now.getTime() &&
    until.getTime() <= now.getTime() + MAX_EXTENSION_DAYS * DAY_MS
  );
}
