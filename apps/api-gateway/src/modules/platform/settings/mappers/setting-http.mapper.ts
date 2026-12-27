import { SETTINGS, isSettingKey, type Setting } from '@app/contracts';
import type { SettingDto } from '../dto/setting.dto';

/** Undefined: a key this Gateway does not know yet (newer Experience). */
export function toSettingDto(item: Setting): SettingDto | undefined {
  if (!isSettingKey(item.key)) return undefined;
  const definition = SETTINGS[item.key];
  return {
    key: item.key,
    value: JSON.parse(item.valueJson) as unknown,
    default: definition.defaultValue,
    description: definition.description,
    ...(item.updatedAt && { updatedAt: item.updatedAt }),
    ...(item.updatedByUserId && { updatedByUserId: item.updatedByUserId }),
  };
}
