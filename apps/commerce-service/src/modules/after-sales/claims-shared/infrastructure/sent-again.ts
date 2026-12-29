import { createHash } from 'node:crypto';
import { CLAIM_ACTION, type StoredClaim } from '../domain/stored-claim';

/**
 * Written by the system, by Production or by a payment, or as a consequence of a step, and not by a step that
 * somebody can send again.
 */
const BETWEEN_STEPS: ReadonlySet<string> = new Set([
  CLAIM_ACTION.RING_WRITTEN_OFF,
  CLAIM_ACTION.WORK_WAITS,
  CLAIM_ACTION.WORK_STARTED,
  CLAIM_ACTION.WORK_MOVED,
  CLAIM_ACTION.WORK_PASSED,
  CLAIM_ACTION.FEE_PAID,
  CLAIM_ACTION.REFUND_RENEWED,
  CLAIM_ACTION.PICKUP_REMINDED,
  CLAIM_ACTION.OVERDUE,
]);

/** The answer of the first time was lost, or it was sent twice: `request` is what the last step was. */
export function isSentAgain(
  { history }: StoredClaim,
  request: readonly unknown[],
): boolean {
  const last = history.findLast(({ action }) => !BETWEEN_STEPS.has(action));
  return last?.changes.request === hashOf(request);
}

/** Kept in the audit log with the step. */
export function hashOf(request: readonly unknown[]): string {
  return createHash('sha256').update(JSON.stringify(request)).digest('hex');
}
