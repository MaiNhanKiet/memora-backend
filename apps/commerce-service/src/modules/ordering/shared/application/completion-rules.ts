import type { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { CompletionRules } from '../domain/completion-day';

export async function completionRules(
  settings: PlatformSettings,
): Promise<CompletionRules> {
  const [presetDays, holidays] = await Promise.all([
    settings.get('preset_completion_days'),
    settings.get('store_holidays'),
  ]);
  return { presetDays, holidays };
}
