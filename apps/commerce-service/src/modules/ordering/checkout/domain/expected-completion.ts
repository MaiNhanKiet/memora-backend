import {
  isEngraved,
  type CartLine,
} from '../../../shared/cart-rings/cart-line';
import {
  presetCompletionDay,
  type CompletionRules,
} from '../../../shared/ring-production/preset-completion';
import { lastCompletionDay } from '../../shared/domain/completion-day';

/** When all of them are finished if the deposit is paid now. Undefined while one has no day yet. */
export function expectedCompletionDay(
  lines: readonly CartLine[],
  now: Date,
  rules: CompletionRules,
): string | undefined {
  return lastCompletionDay(lines.map((line) => dayOf(line, now, rules)));
}

function dayOf(
  line: CartLine,
  now: Date,
  rules: CompletionRules,
): string | undefined {
  if (line.designType === 'CUSTOM') return line.quote?.expectedCompletionDate;
  // Its days start when the customer confirms the drawing, which nobody knows yet.
  const waitsForFingerprint = line.engravings?.some(
    ({ engravingType }) => engravingType === 'FINGERPRINT',
  );
  return waitsForFingerprint
    ? undefined
    : presetCompletionDay(now, isEngraved(line), rules);
}
