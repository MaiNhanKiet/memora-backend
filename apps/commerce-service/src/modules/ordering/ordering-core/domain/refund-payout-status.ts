/**
 * C3 (WP10): status of one PayOS Payout ("chi ho") that pays back one refund. Pure rules.
 */

export const REFUND_PAYOUT_STATUSES = [
  'SUBMITTING',
  'PROCESSING',
  'UNKNOWN',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'REJECTED',
  'REVERSED',
] as const;
export type RefundPayoutStatus = (typeof REFUND_PAYOUT_STATUSES)[number];

/** May still move money: block a new payout and the manual path for the same refund. */
export const UNRESOLVED_PAYOUT_STATUSES: readonly RefundPayoutStatus[] = [
  'SUBMITTING',
  'PROCESSING',
  'UNKNOWN',
];
/** Money did not reach the customer: the refund returns to the manual transfer path. */
export const FAILED_PAYOUT_STATUSES: readonly RefundPayoutStatus[] = [
  'FAILED',
  'CANCELLED',
  'REJECTED',
  'REVERSED',
];

export function isUnresolvedPayout(status: string): boolean {
  return (UNRESOLVED_PAYOUT_STATUSES as readonly string[]).includes(status);
}

export function isFailedPayout(status: string): boolean {
  return (FAILED_PAYOUT_STATUSES as readonly string[]).includes(status);
}

/** What PayOS reports for one payout (subset of `payouts.get` / `payouts.list`). */
export interface PayoutSnapshot {
  readonly id: string;
  readonly referenceId: string;
  readonly approvalState?: string | null;
  readonly transactions?: readonly {
    readonly referenceId: string;
    readonly amount: number;
    readonly state?: string | null;
    readonly reference?: string | null;
    readonly toAccountName?: string | null;
    readonly errorCode?: string | null;
    readonly errorMessage?: string | null;
  }[];
}

export interface PayoutUpdate {
  readonly status: RefundPayoutStatus;
  readonly providerPayoutId?: string;
  readonly approvalState?: string;
  readonly bankReference?: string;
  readonly recipientName?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

/**
 * Same mapping as the LIVE lab (`applyPayout`): the transaction with our reference decides; an
 * amount that differs from ours is UNKNOWN (reconcile by hand); without a transaction only a
 * REJECTED or CANCELLED approval is final, anything else is still PROCESSING.
 */
export function mapPayoutSnapshot(
  expected: { readonly referenceId: string; readonly amount: number },
  snapshot: PayoutSnapshot,
): PayoutUpdate {
  if (snapshot.referenceId !== expected.referenceId)
    return {
      status: 'UNKNOWN',
      providerPayoutId: snapshot.id,
      errorCode: 'PAYOUT_REFERENCE_MISMATCH',
    };
  const transaction = snapshot.transactions?.find(
    (row) => row.referenceId === expected.referenceId,
  );
  const approvalState = snapshot.approvalState ?? undefined;
  const common = {
    providerPayoutId: snapshot.id,
    approvalState,
    bankReference: transaction?.reference ?? undefined,
    recipientName: transaction?.toAccountName ?? undefined,
    errorCode: transaction?.errorCode ?? undefined,
    errorMessage: transaction?.errorMessage ?? undefined,
  };
  if (transaction && Number(transaction.amount) !== expected.amount)
    return {
      ...common,
      status: 'UNKNOWN',
      errorCode: 'PAYOUT_AMOUNT_MISMATCH',
    };
  switch (transaction?.state) {
    case 'SUCCEEDED':
      return { ...common, status: 'SUCCEEDED' };
    case 'REVERSED':
      return { ...common, status: 'REVERSED' };
    case 'FAILED':
      return { ...common, status: 'FAILED' };
    case 'CANCELLED':
      return { ...common, status: 'CANCELLED' };
    default:
      break;
  }
  if (!transaction && approvalState === 'REJECTED')
    return { ...common, status: 'REJECTED' };
  if (!transaction && approvalState === 'CANCELLED')
    return { ...common, status: 'CANCELLED' };
  return { ...common, status: 'PROCESSING' };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Reconcile worker tick; also the first delay after a payout is submitted. */
export const RECONCILE_TICK_MS = 2 * MINUTE;
/** A payout that is still unresolved after this is handed to the Manager. */
export const RECONCILE_STOP_AFTER_MS = 7 * 24 * HOUR;
/** A SUBMITTING row older than this lost its create call (crash): reconcile it by reference. */
export const SUBMITTING_GRACE_MS = 5 * MINUTE;

/** Every 2 minutes for the first hour, then slower: 10 min up to 6 h, 30 min up to 24 h, then hourly. */
export function nextReconcileDelayMs(ageMs: number): number {
  if (ageMs < HOUR) return RECONCILE_TICK_MS;
  if (ageMs < 6 * HOUR) return 10 * MINUTE;
  if (ageMs < 24 * HOUR) return 30 * MINUTE;
  return HOUR;
}

export type ReconcileSchedule =
  | { readonly stop: true }
  | { readonly stop: false; readonly nextCheckAt: Date };

/** Next check of an unresolved payout, or stop after 7 days (the Manager is told instead). */
export function reconcileSchedule(
  submittedAt: Date,
  now: Date,
): ReconcileSchedule {
  const age = Math.max(0, now.getTime() - submittedAt.getTime());
  if (age >= RECONCILE_STOP_AFTER_MS) return { stop: true };
  return {
    stop: false,
    nextCheckAt: new Date(now.getTime() + nextReconcileDelayMs(age)),
  };
}
