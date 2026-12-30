import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import {
  SETTINGS,
  STORE_HOURS,
  parseSettingValue,
  type Setting,
  type SettingKey,
  type SettingValues,
} from '@app/contracts';
import { PlatformSettingsGrpcClient } from '../../clients/platform-settings-grpc.client';
import { ApiGetStoreInfo } from '../docs/store-info.swagger';
import type { StoreInfoDto } from '../dto/store-info.dto';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

@ApiTags('store')
@Controller('store')
export class StoreInfoController {
  constructor(private readonly settings: PlatformSettingsGrpcClient) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiGetStoreInfo()
  async get(): Promise<StoreInfoDto> {
    const { items = [] } = await this.settings.get({
      keys: ['store_contact', 'store_holidays'],
    });
    const { name, address, phone } = valueOf(items, 'store_contact');
    const today = new Date(Date.now() + VIETNAM_OFFSET_MS)
      .toISOString()
      .slice(0, 10);
    return {
      name,
      address,
      phone,
      hours: {
        weekdays: [...STORE_HOURS.WEEKDAYS],
        opensAt: STORE_HOURS.OPENS_AT,
        closesAt: STORE_HOURS.CLOSES_AT,
      },
      holidays: valueOf(items, 'store_holidays').filter((day) => day >= today),
    };
  }
}

/** An Experience that does not know the key yet leaves it out. */
function valueOf<K extends SettingKey>(
  items: readonly Setting[],
  key: K,
): SettingValues[K] {
  const item = items.find((setting) => setting.key === key);
  const value = item && parseSettingValue(key, JSON.parse(item.valueJson));
  return value ?? SETTINGS[key].defaultValue;
}
