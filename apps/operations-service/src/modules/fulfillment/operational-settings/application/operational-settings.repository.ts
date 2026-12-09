import type { OperationalSetting, OperationalSettingKey } from '@app/contracts';

export interface UpdateOperationalSettingCommand {
  readonly key: OperationalSettingKey;
  /** Already validated and normalized for the key. */
  readonly value: number;
  readonly expectedUpdatedAt: Date;
  readonly requestId: string;
  readonly actorUserId: string;
}

export interface OperationalSettingsRepository {
  /** Stored settings of the known keys, ordered by key. */
  list(): Promise<readonly OperationalSetting[]>;

  /**
   * In one transaction, with the setting row locked: replays a known requestId (same key,
   * value and actor return the first result; anything else is 409), checks
   * expectedUpdatedAt (409 OPERATIONAL_SETTING_CONFLICT), then writes the new value and
   * one history row. 404 when the setting row does not exist.
   */
  update(command: UpdateOperationalSettingCommand): Promise<OperationalSetting>;
}

export const OPERATIONAL_SETTINGS_REPOSITORY = Symbol(
  'OPERATIONAL_SETTINGS_REPOSITORY',
);
