import {
  QC_CHECKLIST_CRITERIA,
  type JewelerWorkEndReason,
  type JewelerWorkState,
} from '@app/contracts';

/**
 * J-BE-01: one state the jeweler app groups by, from the facts BE already holds. QC comes from
 * the round of this Work Order only (a REWORK reuses the attempt); a PASS or a decided FAIL ends
 * the Work Order, a FAIL without decision waits for the Manager.
 */
export function jewelerWorkState(work: {
  readonly status: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly pendingIncidentCount: number;
  readonly qcRound?: {
    readonly result?: string;
    readonly disposition?: string;
  };
}): { workState: JewelerWorkState; endReason?: JewelerWorkEndReason } {
  if (work.status === 'CANCELLED')
    return { workState: 'ENDED', endReason: 'CANCELLED' };
  const result = work.qcRound?.result;
  if (result === 'PASS') return { workState: 'ENDED', endReason: 'QC_PASSED' };
  if (result === 'FAIL') {
    const ended: Record<string, JewelerWorkEndReason> = {
      REWORK: 'REWORK_ISSUED',
      REMAKE: 'REMAKE_ISSUED',
      SCRAP: 'SCRAPPED',
    };
    const endReason = ended[work.qcRound?.disposition ?? ''];
    return endReason
      ? { workState: 'ENDED', endReason }
      : { workState: 'QC_FAILED_AWAITING_DECISION' };
  }
  if (work.completedAt) return { workState: 'AWAITING_QC' };
  if (work.pendingIncidentCount > 0) return { workState: 'BLOCKED' };
  return { workState: work.startedAt ? 'IN_PROGRESS' : 'TO_DO' };
}

/** J-BE-02: the Final QC checklist criteria recorded as not passed. */
export function failedCriteriaOf(checklist: unknown): string[] {
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist))
    return [];
  const values = checklist as Record<string, unknown>;
  return QC_CHECKLIST_CRITERIA.filter((key) => values[key] === false);
}
