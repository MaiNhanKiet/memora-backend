import {
  SYSTEM_CONFIGURATIONS,
  isSystemConfigurationKey,
  type SystemConfiguration,
  type SystemConfigurationVersion,
} from '@app/contracts';
import type {
  SystemConfigurationDto,
  SystemConfigurationVersionDto,
} from '../dto/system-configuration.dto';

/** The stored JSON value; a value that is not a number or a string never reaches a client. */
function readValue(valueJson: string | undefined): number | string {
  try {
    const value: unknown = JSON.parse(valueJson ?? '');
    if (typeof value === 'number' || typeof value === 'string') return value;
  } catch {
    // fall through
  }
  throw new Error('Invalid system configuration value from experience-service');
}

/** Experience value plus the registry facts (group, type, default, limits, description). */
export function toSystemConfigurationDto(
  item: SystemConfiguration,
): SystemConfigurationDto | undefined {
  // A key this Gateway does not know yet (newer Experience) is not shown.
  if (!isSystemConfigurationKey(item.key)) return undefined;
  const definition = SYSTEM_CONFIGURATIONS[item.key];
  return {
    key: item.key,
    group: definition.group,
    valueType: definition.valueType,
    value: readValue(item.valueJson),
    default: definition.defaultValue,
    ...('min' in definition && { min: definition.min, max: definition.max }),
    description: definition.description,
    version: item.version ?? 0,
    ...(item.updatedAt && { updatedAt: item.updatedAt }),
    ...(item.updatedByUserId && { updatedByUserId: item.updatedByUserId }),
  };
}

export function toSystemConfigurationVersionDto(
  item: SystemConfigurationVersion,
): SystemConfigurationVersionDto {
  return {
    key: item.key,
    version: item.version,
    value: readValue(item.valueJson),
    status: item.status,
    ...(item.effectiveFrom && { effectiveFrom: item.effectiveFrom }),
    ...(item.effectiveTo && { effectiveTo: item.effectiveTo }),
    ...(item.updatedByUserId && { updatedByUserId: item.updatedByUserId }),
    createdAt: item.createdAt,
  };
}
