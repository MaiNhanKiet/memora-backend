import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  SYSTEM_CONFIGURATION_GROUPS,
  SYSTEM_CONFIGURATION_INVALID_VALUE,
  SYSTEM_CONFIGURATION_KEYS,
  SYSTEM_CONFIGURATION_LINKED_KEYS,
  SYSTEM_CONFIGURATION_NOT_FOUND,
  SYSTEM_CONFIGURATIONS,
  isDeliveryHoldPairValid,
  isSystemConfigurationKey,
  normalizeSystemConfigurationValue,
  type GetSystemConfigurationsRequest,
  type GetSystemConfigurationsResponse,
  type ListSystemConfigurationHistoryRequest,
  type ListSystemConfigurationHistoryResponse,
  type ListSystemConfigurationsRequest,
  type ListSystemConfigurationsResponse,
  type SystemConfiguration,
  type SystemConfigurationGroup,
  type SystemConfigurationKey,
  type SystemConfigurationVersion,
  type UpdateSystemConfigurationRequest,
} from '@app/contracts';
import {
  SYSTEM_CONFIGURATION_REPOSITORY,
  type SystemConfigurationRecord,
  type SystemConfigurationRepository,
  type UpdateSystemConfigurationCommand,
} from './system-configuration.repository';

/** Most versions one history response returns. */
export const SYSTEM_CONFIGURATION_HISTORY_LIMIT = 100;
/** Most keys one service read asks for. */
const MAX_READ_KEYS = 50;
/** Longest value_json accepted from the Gateway (the largest value is a 254-char email). */
const MAX_VALUE_JSON_LENGTH = 1024;

function toConfiguration(
  record: SystemConfigurationRecord,
): SystemConfiguration {
  return {
    key: record.key,
    valueJson: JSON.stringify(record.value),
    version: record.version,
    updatedAt: (record.effectiveFrom ?? record.createdAt).toISOString(),
    ...(record.updatedByUserId && { updatedByUserId: record.updatedByUserId }),
  };
}

function toVersion(
  record: SystemConfigurationRecord,
): SystemConfigurationVersion {
  return {
    key: record.key,
    version: record.version,
    valueJson: JSON.stringify(record.value),
    status: record.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
    ...(record.effectiveFrom && {
      effectiveFrom: record.effectiveFrom.toISOString(),
    }),
    ...(record.effectiveTo && {
      effectiveTo: record.effectiveTo.toISOString(),
    }),
    ...(record.updatedByUserId && { updatedByUserId: record.updatedByUserId }),
    createdAt: record.createdAt.toISOString(),
  };
}

function requireKnownKey(key: unknown): SystemConfigurationKey {
  if (!isSystemConfigurationKey(key))
    throw new NotFoundException(SYSTEM_CONFIGURATION_NOT_FOUND);
  return key;
}

function parseValueJson(valueJson: unknown): unknown {
  if (
    typeof valueJson !== 'string' ||
    valueJson === '' ||
    valueJson.length > MAX_VALUE_JSON_LENGTH
  )
    return undefined;
  try {
    return JSON.parse(valueJson) as unknown;
  } catch {
    return undefined;
  }
}

/** A1 cross rule for a change of `key` to `value`, or undefined when the key has none. */
function linkedRule(
  key: SystemConfigurationKey,
  value: number | string,
): UpdateSystemConfigurationCommand['linked'] {
  const linkedKey = SYSTEM_CONFIGURATION_LINKED_KEYS[key];
  if (!linkedKey) return undefined;
  return {
    key: linkedKey,
    allows: (linkedValue: unknown) => {
      // A missing or unreadable partner is judged by its registry default.
      const partner =
        normalizeSystemConfigurationValue(linkedKey, linkedValue) ??
        SYSTEM_CONFIGURATIONS[linkedKey].defaultValue;
      return key === 'DELIVERY_HOLD_HOURS'
        ? isDeliveryHoldPairValid(Number(value), Number(partner))
        : isDeliveryHoldPairValid(Number(partner), Number(value));
    },
  };
}

/**
 * Plan A2-A4: the central system configurations. Admin reads and changes go through the Gateway
 * (route permission checked there; the actor id comes from the verified actor only). Services read
 * the ACTIVE values with GetSystemConfigurations.
 */
@Injectable()
export class SystemConfigurationUseCases {
  constructor(
    @Inject(SYSTEM_CONFIGURATION_REPOSITORY)
    private readonly repository: SystemConfigurationRepository,
  ) {}

  /** Every registry key of the group in registry order; a key without a row shows its default. */
  async list(
    request: ListSystemConfigurationsRequest,
  ): Promise<ListSystemConfigurationsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const group = request.group || undefined;
    if (
      group !== undefined &&
      !(SYSTEM_CONFIGURATION_GROUPS as readonly string[]).includes(group)
    )
      throw new BadRequestException('Unknown system configuration group');
    const keys = SYSTEM_CONFIGURATION_KEYS.filter(
      (key) =>
        group === undefined ||
        SYSTEM_CONFIGURATIONS[key].group ===
          (group as SystemConfigurationGroup),
    );
    const active = new Map(
      (await this.repository.findActive(keys)).map((record) => [
        record.key,
        record,
      ]),
    );
    return {
      items: keys.map((key) => {
        const record = active.get(key);
        return record
          ? toConfiguration(record)
          : {
              key,
              valueJson: JSON.stringify(
                SYSTEM_CONFIGURATIONS[key].defaultValue,
              ),
              version: 0,
            };
      }),
    };
  }

  async update(
    request: UpdateSystemConfigurationRequest,
  ): Promise<SystemConfiguration> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const key = requireKnownKey(request.key);
    if (typeof request.requestId !== 'string' || !isUUID(request.requestId))
      throw new BadRequestException('requestId must be a UUID');
    const expectedVersion = Number(request.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1)
      throw new BadRequestException('expectedVersion must be an integer >= 1');
    const value = normalizeSystemConfigurationValue(
      key,
      parseValueJson(request.valueJson),
    );
    if (value === undefined)
      throw new BadRequestException(SYSTEM_CONFIGURATION_INVALID_VALUE);
    const record = await this.repository.update({
      key,
      value,
      expectedVersion,
      requestId: request.requestId.toLowerCase(),
      actorUserId: actor.userId,
      linked: linkedRule(key, value),
    });
    return toConfiguration(record);
  }

  async history(
    request: ListSystemConfigurationHistoryRequest,
  ): Promise<ListSystemConfigurationHistoryResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const key = requireKnownKey(request.key);
    const versions = await this.repository.listVersions(
      key,
      SYSTEM_CONFIGURATION_HISTORY_LIMIT,
    );
    return { items: versions.map(toVersion) };
  }

  /** Service read: the ACTIVE values of the known keys asked for (unknown keys are skipped). */
  async get(
    request: GetSystemConfigurationsRequest,
  ): Promise<GetSystemConfigurationsResponse> {
    const requested = request.keys ?? [];
    if (
      requested.length < 1 ||
      requested.length > MAX_READ_KEYS ||
      !requested.every((key) => typeof key === 'string')
    )
      throw new BadRequestException('keys must hold 1 to 50 keys');
    const keys = [...new Set(requested)].filter(isSystemConfigurationKey);
    if (keys.length === 0) return { items: [] };
    const records = await this.repository.findActive(keys);
    return { items: records.map(toConfiguration) };
  }
}
