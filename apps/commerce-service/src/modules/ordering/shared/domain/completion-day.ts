import type { PresetCompletionSetting } from '@app/contracts';
import { workingDayAfter } from '../../../shared/claims/working-days';
import { vietnamDate } from '../../../shared/vietnam-day';
import {
  depositOfOrder,
  type StoredEngraving,
  type StoredOrder,
  type StoredRing,
} from './stored-order';

/** How long a Preset ring takes. The day of a Custom ring is in its quote. */
export interface CompletionRules {
  readonly presetDays: PresetCompletionSetting;
  readonly holidays: readonly string[];
}

/** `YYYY-MM-DD`: the last of the working days after `start`, which does not count itself. */
export function presetCompletionDay(
  start: Date,
  isEngraved: boolean,
  { presetDays, holidays }: CompletionRules,
): string {
  const days = isEngraved ? presetDays.engraved : presetDays.plain;
  return workingDayAfter(vietnamDate(start), days, holidays);
}

/** The rings are handed over together, so the last one counts. Undefined while one of them has no day. */
export function lastCompletionDay(
  days: readonly (string | undefined)[],
): string | undefined {
  return days.every((day) => day !== undefined)
    ? [...days].sort().at(-1)
    : undefined;
}

/** The same order with the day of its Preset rings: nothing is made before the deposit. */
export function withCompletionDays(
  order: StoredOrder,
  rules: CompletionRules,
): StoredOrder {
  const paidAt = depositOfOrder(order)?.paidAt;
  if (!paidAt) return order;
  return {
    ...order,
    rings: order.rings.map((ring) =>
      isPreset(ring)
        ? { ...ring, promisedDay: presetDayOf(ring, paidAt, rules) }
        : ring,
    ),
  };
}

export function isPreset({ design }: Pick<StoredRing, 'design'>): boolean {
  return design.designType === 'PRESET';
}

/** A later due date of the workshop is nearer to the truth than the rule. */
function presetDayOf(
  { engravings, dueDay }: StoredRing,
  paidAt: Date,
  rules: CompletionRules,
): string | undefined {
  const start = startOf(engravings, paidAt);
  if (!start) return undefined;
  const day = presetCompletionDay(start, engravings.length > 0, rules);
  return dueDay && dueDay > day ? dueDay : day;
}

/** A fingerprint is engraved once the customer confirmed how it is drawn. */
function startOf(
  engravings: readonly StoredEngraving[],
  paidAt: Date,
): Date | undefined {
  let start = paidAt;
  for (const { engravingType, confirmedAt } of engravings) {
    if (engravingType !== 'FINGERPRINT') continue;
    if (!confirmedAt) return undefined;
    if (confirmedAt > start) start = confirmedAt;
  }
  return start;
}
