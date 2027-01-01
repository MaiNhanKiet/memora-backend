import type {
  PresetCompletionSetting,
  PricedEngravingType,
} from '@app/contracts';
import { workingDayAfter } from '../claims/working-days';
import type { PlatformSettings } from '../experience-grpc/platform-settings';
import { vietnamDate } from '../vietnam-day';

/** How long a Preset ring takes. The day of a Custom ring is in its quote. */
export interface CompletionRules {
  readonly presetDays: PresetCompletionSetting;
  readonly holidays: readonly string[];
}

export async function completionRules(
  settings: PlatformSettings,
): Promise<CompletionRules> {
  const [presetDays, holidays] = await Promise.all([
    settings.get('preset_completion_days'),
    settings.get('store_holidays'),
  ]);
  return { presetDays, holidays };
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

/** The day of an ordered Preset ring. Undefined while its fingerprint is not confirmed. */
export function orderedPresetDay(
  engravings: readonly {
    readonly engravingType: PricedEngravingType;
    readonly confirmedAt?: Date;
  }[],
  paidAt: Date,
  rules: CompletionRules,
): string | undefined {
  let start = paidAt;
  for (const { engravingType, confirmedAt } of engravings) {
    // A fingerprint is engraved once the customer confirmed how it is drawn.
    if (engravingType !== 'FINGERPRINT') continue;
    if (!confirmedAt) return undefined;
    if (confirmedAt > start) start = confirmedAt;
  }
  return presetCompletionDay(start, engravings.length > 0, rules);
}
