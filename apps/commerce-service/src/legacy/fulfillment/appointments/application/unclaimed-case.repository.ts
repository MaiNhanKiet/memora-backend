import type {
  UnclaimedCaseRecord,
  UnclaimedDecisionRecord,
} from './unclaimed-case.state';

export const UNCLAIMED_CASES = Symbol('UNCLAIMED_CASES');

export interface RecordUnclaimedDecision {
  readonly decision: UnclaimedDecisionRecord;
  /** When set, the case must still be OPEN at this time inside the transaction. */
  readonly requireOpenAt?: Date;
  readonly extensionReminderAt?: Date;
  readonly extensionReviewAt?: Date;
}

export interface UnclaimedCaseRepository {
  /** Every case day 30 opened, oldest first. */
  listCases(): Promise<UnclaimedCaseRecord[]>;
  getCase(orderId: string): Promise<UnclaimedCaseRecord | undefined>;
  /**
   * Stores the decision (and the extension events) once per request id and returns the stored
   * decision: the existing one on a repeat. Throws ConflictException when the request id
   * belongs to another order or when `requireOpenAt` no longer holds.
   */
  recordDecision(
    input: RecordUnclaimedDecision,
  ): Promise<UnclaimedDecisionRecord>;
}
