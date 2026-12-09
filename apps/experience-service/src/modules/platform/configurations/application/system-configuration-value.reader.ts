import { Inject, Injectable } from '@nestjs/common';
import {
  SYSTEM_CONFIGURATION_DEFAULTS,
  normalizeSystemConfigurationValue,
  type SystemConfigurationKey,
  type SystemConfigurationValue,
} from '@app/contracts';
import {
  SYSTEM_CONFIGURATION_REPOSITORY,
  type SystemConfigurationRepository,
} from './system-configuration.repository';

/**
 * In-process read of one configuration for other Experience modules (audit and notification
 * retention). Returns the ACTIVE value, or the registry default when no valid row is stored.
 * Read errors propagate so the caller decides its own fallback.
 */
@Injectable()
export class SystemConfigurationValueReader {
  constructor(
    @Inject(SYSTEM_CONFIGURATION_REPOSITORY)
    private readonly repository: SystemConfigurationRepository,
  ) {}

  async value<K extends SystemConfigurationKey>(
    key: K,
  ): Promise<SystemConfigurationValue<K>> {
    const [record] = await this.repository.findActive([key]);
    const value = record
      ? normalizeSystemConfigurationValue(key, record.value)
      : undefined;
    return value ?? SYSTEM_CONFIGURATION_DEFAULTS[key];
  }
}
