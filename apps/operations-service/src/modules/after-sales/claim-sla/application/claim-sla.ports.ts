import type { EscalationLevel } from '../domain/claim-sla.policy';

export const CLAIM_SLA_QUOTES = Symbol('CLAIM_SLA_QUOTES');
export const CLAIM_SLA_NOTIFIER = Symbol('CLAIM_SLA_NOTIFIER');

/** Whether Commerce has issued the service quote of the approved paid-maintenance decision. */
export interface ClaimSlaQuotes {
  isQuoteIssued(claimId: string, decisionEventId: string): Promise<boolean>;
}

export interface ClaimSlaOverdueNotice {
  readonly level: EscalationLevel;
  readonly claimId: string;
  readonly claimNo: string;
  readonly milestone: string;
  readonly dueAt: Date;
  /** Undefined: every active Manager. */
  readonly recipientUserId?: string;
}

export interface ClaimSlaNotifier {
  /**
   * Idempotent per (claim, milestone, level, recipient). False when nobody could receive it.
   * Throws when it cannot be queued.
   */
  notifyOverdue(notice: ClaimSlaOverdueNotice): Promise<boolean>;
}
