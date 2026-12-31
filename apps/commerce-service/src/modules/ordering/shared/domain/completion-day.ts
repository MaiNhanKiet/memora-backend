import {
  orderedPresetDay,
  type CompletionRules,
} from '../../../shared/ring-production/preset-completion';
import {
  depositOfOrder,
  type StoredOrder,
  type StoredRing,
} from './stored-order';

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
  const day = orderedPresetDay(engravings, paidAt, rules);
  return day && dueDay && dueDay > day ? dueDay : day;
}
