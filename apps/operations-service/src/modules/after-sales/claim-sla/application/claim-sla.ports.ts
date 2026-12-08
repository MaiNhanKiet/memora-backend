import type { EscalationLevel } from '../domain/claim-sla.policy';

export const CLAIM_SLA_QUOTES = Symbol('CLAIM_SLA_QUOTES');
export const CLAIM_SLA_RECIPIENTS = Symbol('CLAIM_SLA_RECIPIENTS');
export const CLAIM_SLA_NOTIFIER = Symbol('CLAIM_SLA_NOTIFIER');

/** Whether Commerce has issued the service quote of the approved paid-maintenance decision. */
export interface ClaimSlaQuotes {
  isQuoteIssued(claimId: string, decisionEventId: string): Promise<boolean>;
}

export interface ClaimSlaRecipients {
  /** Undefined when the user has no usable email or IAM is unavailable. */
  ownerEmail(userId: string): Promise<string | undefined>;
  /** Every address the "all Managers" level goes to. May be empty. */
  managerEmails(): Promise<string[]>;
}

export interface ClaimSlaOverdueNotice {
  readonly level: EscalationLevel;
  readonly claimId: string;
  readonly claimNo: string;
  readonly milestone: string;
  readonly dueAt: Date;
  readonly recipientEmail: string;
  readonly recipientUserId: string | undefined;
}

export interface ClaimSlaNotifier {
  /** Idempotent per (claim, milestone, level, recipient). Throws when delivery cannot be queued. */
  notifyOverdue(notice: ClaimSlaOverdueNotice): Promise<void>;
}
