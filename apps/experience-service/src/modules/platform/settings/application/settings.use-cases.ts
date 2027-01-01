import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  SETTINGS,
  SETTING_KEYS,
  SETTING_REASONS,
  isSettingKey,
  parseSettingValue,
  type GetSettingsRequest,
  type GetSettingsResponse,
  type Setting,
  type SettingKey,
  type UpdateSettingRequest,
} from '@app/contracts';
import { getClientIp } from '@app/logger';
import {
  SETTINGS_REPOSITORY,
  type SettingsRepository,
  type StoredSetting,
} from './settings.repository';

@Injectable()
export class SettingsUseCases {
  private readonly logger = new Logger(SettingsUseCases.name);

  constructor(
    @Inject(SETTINGS_REPOSITORY)
    private readonly repository: SettingsRepository,
  ) {}

  async get(request: GetSettingsRequest): Promise<GetSettingsResponse> {
    const requested = request.keys ?? [];
    const keys =
      requested.length === 0 ? SETTING_KEYS : requested.filter(isSettingKey);
    const stored = new Map(
      (await this.repository.find(keys)).map((row) => [row.key, row]),
    );
    return { items: keys.map((key) => this.toSetting(key, stored.get(key))) };
  }

  async update(request: UpdateSettingRequest): Promise<Setting> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const { key } = request;
    if (!isSettingKey(key)) {
      throw new NotFoundException(SETTING_REASONS.NOT_FOUND);
    }
    const value = parseSettingValue(key, parseJson(request.valueJson));
    if (value === undefined) {
      throw new BadRequestException(SETTING_REASONS.INVALID_VALUE);
    }
    const definition = SETTINGS[key];
    const result = await this.repository.save({
      key,
      value,
      defaultValue: definition.defaultValue,
      description: definition.description,
      actorUserId: actor.userId,
      ipAddress: getClientIp(),
      expectedUpdatedAt: parseExpected(request.expectedUpdatedAt),
    });
    if (result.outcome === 'STALE') {
      throw new ConflictException(SETTING_REASONS.CHANGED);
    }
    return this.toSetting(key, result.setting);
  }

  /** The stored value, or the default when nothing valid is stored. */
  private toSetting(key: SettingKey, row: StoredSetting | undefined): Setting {
    const stored =
      row === undefined ? undefined : parseSettingValue(key, row.value);
    if (row !== undefined && stored === undefined) {
      this.logger.warn(`Setting ${key} holds an invalid value: default used`);
    }
    return {
      key,
      valueJson: JSON.stringify(stored ?? SETTINGS[key].defaultValue),
      ...(row !== undefined && { updatedAt: row.updatedAt.toISOString() }),
      ...(row?.updatedByUserId !== undefined && {
        updatedByUserId: row.updatedByUserId,
      }),
    };
  }
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function parseExpected(value: string | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('expectedUpdatedAt is not a date');
  }
  return date;
}
