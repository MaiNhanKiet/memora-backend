import {
  OPERATIONAL_SETTING_KEYS,
  type OperationalSettingKey,
} from '@app/contracts';
import type { Prisma } from '../../../../../../generated/prisma/client';
import {
  DEFAULT_OPERATIONAL_SETTINGS,
  isOperationalSettingKey,
  normalizeOperationalSettingValue,
  type OperationalSettingValues,
} from '../operational-settings';

/**
 * Current operational settings, read with the caller's client. Pass the open transaction of
 * the decision (booking, trip capacity, redelivery) so the setting is read in that transaction.
 * A missing row or an unreadable value falls back to the default, which is the value used
 * before the setting existed.
 */
export async function readOperationalSettings(
  db: Pick<Prisma.TransactionClient, 'operational_settings'>,
): Promise<OperationalSettingValues> {
  const rows = await db.operational_settings.findMany({
    where: { key: { in: [...OPERATIONAL_SETTING_KEYS] } },
    select: { key: true, value_json: true },
  });
  const values: Record<OperationalSettingKey, number> = {
    ...DEFAULT_OPERATIONAL_SETTINGS,
  };
  for (const row of rows) {
    if (!isOperationalSettingKey(row.key)) continue;
    const value = normalizeOperationalSettingValue(row.key, row.value_json);
    if (value !== undefined) values[row.key] = value;
  }
  return values;
}
