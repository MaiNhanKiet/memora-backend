import { Inject, Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  parseSettingValue,
  PLATFORM_SETTINGS_SERVICE_NAME,
  SETTING_REASONS,
  type PlatformSettingsServiceClient,
  type SettingKey,
  type SettingValues,
} from '@app/contracts';
import { codeOf } from './asset-files';
import { EXPERIENCE_GRPC } from './experience-grpc.token';

const SETTINGS_TIMEOUT_MS = 3000;

/** The settings a Manager or an Admin can change. Experience owns them and their defaults. */
@Injectable()
export class PlatformSettings {
  private readonly logger = new Logger(PlatformSettings.name);

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  /** 503 `SETTINGS_UNAVAILABLE` when it cannot be read: a guessed number could become a price. */
  async get<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
    try {
      return await this.read(key);
    } catch (error: unknown) {
      this.logger.error(`Setting ${key} was not read (${codeOf(error)})`);
      throw new RpcException({
        code: GrpcStatus.UNAVAILABLE,
        message: SETTING_REASONS.UNAVAILABLE,
      });
    }
  }

  private async read<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
    const client = this.connection.service<PlatformSettingsServiceClient>(
      PLATFORM_SETTINGS_SERVICE_NAME,
    );
    const { items } = await firstValueFrom(
      client
        .getSettings({ keys: [key] }, this.connection.metadata())
        .pipe(timeout(SETTINGS_TIMEOUT_MS)),
    );
    const setting = items?.find((item) => item.key === key);
    const value =
      setting && parseSettingValue(key, JSON.parse(setting.valueJson));
    if (value === undefined) throw new Error('The value cannot be used');
    return value;
  }
}
