import type { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { ResponseRules } from '../domain/quote-deadline';

export async function responseRules(
  settings: PlatformSettings,
): Promise<ResponseRules> {
  const [days, holidays] = await Promise.all([
    settings.get('quote_response_days'),
    settings.get('store_holidays'),
  ]);
  return { days, holidays };
}
