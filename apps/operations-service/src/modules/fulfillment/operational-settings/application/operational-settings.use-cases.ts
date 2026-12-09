import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  OPERATIONAL_SETTING_INVALID_VALUE,
  type ListOperationalSettingsResponse,
  type OperationalSetting,
  type UpdateOperationalSettingRequest,
} from '@app/contracts';
import {
  isOperationalSettingKey,
  normalizeOperationalSettingValue,
} from '../../shared/operational-settings/operational-settings';
import {
  OPERATIONAL_SETTINGS_REPOSITORY,
  type OperationalSettingsRepository,
} from './operational-settings.repository';

const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * B3, B8: read and change the operational settings. The Gateway checks the route permission
 * (read: DELIVERY_ASSIGN or SYSTEM_SETTINGS_MANAGE; change: SYSTEM_SETTINGS_MANAGE); the actor
 * id comes from the verified actor only.
 */
@Injectable()
export class OperationalSettingsUseCases {
  constructor(
    @Inject(OPERATIONAL_SETTINGS_REPOSITORY)
    private readonly repository: OperationalSettingsRepository,
  ) {}

  async list(): Promise<ListOperationalSettingsResponse> {
    return { settings: await this.repository.list() };
  }

  update(
    request: UpdateOperationalSettingRequest,
    actorUserId: string,
  ): Promise<OperationalSetting> {
    if (!isOperationalSettingKey(request.key))
      throw new BadRequestException('Unknown operational setting key');
    if (typeof request.requestId !== 'string' || !isUUID(request.requestId))
      throw new BadRequestException('requestId must be a UUID');
    const expectedUpdatedAt =
      typeof request.expectedUpdatedAt === 'string' &&
      ISO_INSTANT.test(request.expectedUpdatedAt)
        ? new Date(request.expectedUpdatedAt)
        : undefined;
    if (!expectedUpdatedAt || Number.isNaN(expectedUpdatedAt.getTime()))
      throw new BadRequestException(
        'expectedUpdatedAt must be an ISO-8601 time',
      );
    const value = normalizeOperationalSettingValue(request.key, request.value);
    if (value === undefined)
      throw new BadRequestException(OPERATIONAL_SETTING_INVALID_VALUE);
    return this.repository.update({
      key: request.key,
      value,
      expectedUpdatedAt,
      requestId: request.requestId.toLowerCase(),
      actorUserId,
    });
  }
}
