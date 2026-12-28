import { REFUND_LIMITS } from '@app/contracts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** After this nobody asks PayOS any more, and a Manager decides. */
export const ASK_FOR_MS = REFUND_LIMITS.UNKNOWN_DAYS * 24 * HOUR;

/** What PayOS says about one payout. */
export interface PayoutReport {
  readonly payoutId: string;
  readonly reference: string;
  readonly approvalState?: string;
  readonly transfers: readonly {
    readonly reference: string;
    readonly amountVnd: bigint;
    readonly state?: string;
    readonly transactionCode?: string;
    readonly paidAt?: Date;
    readonly error?: string;
  }[];
}

export type PayoutOutcome =
  /** Not about what was sent: nothing can be concluded from it. */
  | { readonly kind: 'UNCLEAR' }
  | { readonly kind: 'PROCESSING'; readonly payoutId: string }
  | {
      readonly kind: 'SUCCEEDED';
      readonly payoutId: string;
      readonly transactionCode?: string;
      readonly paidAt?: Date;
    }
  /** Without an id: PayOS made no payout, as far as anybody has heard. */
  | {
      readonly kind: 'FAILED';
      readonly payoutId?: string;
      readonly reason: string;
    };

const FAILED_STATES: ReadonlySet<string | undefined> = new Set([
  'FAILED',
  'CANCELLED',
  'REVERSED',
]);
const REFUSED_STATES: ReadonlySet<string | undefined> = new Set([
  'REJECTED',
  'CANCELLED',
]);

/** One payout per refund: the reference and the key against sending twice both come from its id. */
export function payoutReference(paymentId: string): string {
  return `mr_${paymentId.replaceAll('-', '')}`;
}

/**
 * The transfer with our reference decides. Before there is one, only an approval that was refused is
 * final.
 */
export function payoutOutcome(
  sent: { readonly reference: string; readonly amountVnd: bigint },
  report: PayoutReport,
): PayoutOutcome {
  const { payoutId, approvalState } = report;
  if (report.reference !== sent.reference) return { kind: 'UNCLEAR' };
  const transfer = report.transfers.find(
    ({ reference }) => reference === sent.reference,
  );
  if (!transfer) {
    return REFUSED_STATES.has(approvalState)
      ? { kind: 'FAILED', payoutId, reason: String(approvalState) }
      : { kind: 'PROCESSING', payoutId };
  }
  if (transfer.amountVnd !== sent.amountVnd) return { kind: 'UNCLEAR' };
  const { state, transactionCode, paidAt, error } = transfer;
  if (state === 'SUCCEEDED') {
    return { kind: 'SUCCEEDED', payoutId, transactionCode, paidAt };
  }
  return FAILED_STATES.has(state)
    ? { kind: 'FAILED', payoutId, reason: error ?? String(state) }
    : { kind: 'PROCESSING', payoutId };
}

/** Every 2 minutes in the first hour, then less often. */
export function askAgainAfterMs(ageMs: number): number {
  if (ageMs < HOUR) return 2 * MINUTE;
  if (ageMs < 6 * HOUR) return 10 * MINUTE;
  if (ageMs < 24 * HOUR) return 30 * MINUTE;
  return HOUR;
}

/** An error of a bank may repeat the number of the account, which is never stored. */
export function withoutAccountNumbers(text: string): string {
  return text.replace(
    /\d(?:[ .-]?\d){5,}/g,
    (digits) => `***${digits.slice(-4)}`,
  );
}
