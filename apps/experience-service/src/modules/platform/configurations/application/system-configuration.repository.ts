import type {
  SystemConfigurationKey,
  SystemConfigurationVersionStatus,
} from '@app/contracts';

/** One stored version of a configuration key. */
export interface SystemConfigurationRecord {
  readonly key: string;
  readonly version: number;
  /** Parsed config_value_json. */
  readonly value: unknown;
  readonly status: SystemConfigurationVersionStatus | 'DRAFT';
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date;
  readonly updatedByUserId?: string;
  readonly requestId?: string;
  readonly updatedAt: Date;
  readonly createdAt: Date;
}

export interface UpdateSystemConfigurationCommand {
  readonly key: SystemConfigurationKey;
  /** Already validated and normalized for the key. */
  readonly value: number | string;
  readonly expectedVersion: number;
  /** Lower-case UUID. */
  readonly requestId: string;
  readonly actorUserId: string;
  /**
   * Cross rule with another key, checked against that key's ACTIVE value read under the same
   * lock. Returns false when the new value breaks the rule.
   */
  readonly linked?: {
    readonly key: SystemConfigurationKey;
    readonly allows: (linkedValue: unknown) => boolean;
  };
}

export interface SystemConfigurationRepository {
  /** ACTIVE versions of `keys` (keys without a stored row are absent). */
  findActive(
    keys: readonly SystemConfigurationKey[],
  ): Promise<SystemConfigurationRecord[]>;

  /** Versions of `key`, newest first, at most `limit`. */
  listVersions(
    key: SystemConfigurationKey,
    limit: number,
  ): Promise<SystemConfigurationRecord[]>;

  /**
   * In one transaction with the ACTIVE rows of the key (and its linked key) locked:
   * - a known requestId returns its version when key, value and actor match; otherwise 409
   *   REQUEST_ID_IN_USE;
   * - 404 SYSTEM_CONFIGURATION_NOT_FOUND when the key has no ACTIVE row;
   * - 409 SYSTEM_CONFIGURATION_CONFLICT when expectedVersion is not the ACTIVE version;
   * - 400 SYSTEM_CONFIGURATION_INVALID_VALUE when `linked.allows` is false;
   * - otherwise the ACTIVE row becomes INACTIVE (effective_to = change time) and a new ACTIVE row
   *   version + 1 is inserted. Returns the new version.
   */
  update(
    command: UpdateSystemConfigurationCommand,
  ): Promise<SystemConfigurationRecord>;
}

export const SYSTEM_CONFIGURATION_REPOSITORY = Symbol(
  'SYSTEM_CONFIGURATION_REPOSITORY',
);
