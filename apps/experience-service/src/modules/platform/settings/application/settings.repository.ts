export const SETTINGS_REPOSITORY = Symbol('SETTINGS_REPOSITORY');

export interface StoredSetting {
  readonly key: string;
  readonly value: unknown;
  readonly updatedAt: Date;
  readonly updatedByUserId?: string;
}

export interface SaveSettingInput {
  readonly key: string;
  readonly value: unknown;
  /** In force when the key was never saved: the "before" of the first audit event. */
  readonly defaultValue: unknown;
  readonly description: string;
  readonly actorUserId: string;
  readonly ipAddress?: string;
  /** `undefined`: no check. `null`: the key must never have been saved. */
  readonly expectedUpdatedAt?: Date | null;
}

export type SaveSettingResult =
  | {
      readonly outcome: 'SAVED' | 'UNCHANGED';
      readonly setting?: StoredSetting;
    }
  | { readonly outcome: 'STALE' };

export interface SettingsRepository {
  find(keys: readonly string[]): Promise<StoredSetting[]>;
  /** One transaction: the check, the row and its audit event. */
  save(input: SaveSettingInput): Promise<SaveSettingResult>;
}
