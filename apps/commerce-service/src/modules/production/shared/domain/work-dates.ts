import type { RingWorkType, WorkOrderState } from '@app/contracts';
import { promisedDay } from '../../../shared/ring-production/promised-day';

/** `YYYY-MM-DD`, so they compare as text. */
interface WorkDates {
  readonly workType: RingWorkType;
  readonly dueDate?: string;
  readonly quotedDate?: string;
}

/** Later work on a ring has nothing to do with its quote. */
export function promisedDate({
  workType,
  dueDate,
  quotedDate,
}: WorkDates): string | undefined {
  return workType === 'PRODUCTION'
    ? promisedDay({ quotedDate, dueDate })
    : undefined;
}

/** The list of late work orders asks the database the same (`lateOn`). */
export function isLate(
  work: WorkDates & { readonly status: WorkOrderState },
  today: string,
): boolean {
  if (work.status === 'COMPLETED' || work.status === 'CANCELLED') return false;
  const day = work.dueDate ?? promisedDate(work);
  return day !== undefined && day < today;
}

/**
 * What a new due date means for the customer: `tell` is the day to announce. Later than what they know
 * needs a reason. Who knows no day hears of one only when staff give a reason.
 */
export function delayOf({
  promised,
  dueDate,
  reason,
}: {
  readonly promised?: string;
  readonly dueDate?: string;
  readonly reason?: string;
}): { readonly needsReason: boolean; readonly tell?: string } {
  const isLater = dueDate !== undefined && (!promised || dueDate > promised);
  if (!isLater) return { needsReason: false };
  return reason
    ? { needsReason: false, tell: dueDate }
    : { needsReason: promised !== undefined };
}
