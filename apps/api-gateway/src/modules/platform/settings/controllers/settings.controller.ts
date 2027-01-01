import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS, SETTING_REASONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PlatformSettingsGrpcClient } from '../../clients/platform-settings-grpc.client';
import { ApiListSettings, ApiUpdateSetting } from '../docs/settings.swagger';
import {
  SettingKeyParamDto,
  UpdateSettingDto,
  type SettingDto,
} from '../dto/setting.dto';
import { toSettingDto } from '../mappers/setting-http.mapper';

/** `platform.settings`. A Manager reads them for the delivery screens; only an Admin saves. */
@ApiTags('platform-settings')
@Controller('admin/settings')
export class SettingsController {
  constructor(private readonly settings: PlatformSettingsGrpcClient) {}

  @Get()
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_MANAGE,
    PERMISSIONS.SETTING_MANAGE,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiListSettings()
  async list(): Promise<SettingDto[]> {
    const { items = [] } = await this.settings.get({ keys: [] });
    return items.flatMap((item) => toSettingDto(item) ?? []);
  }

  @Put(':key')
  @RequirePermissions(PERMISSIONS.SETTING_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiUpdateSetting()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { key }: SettingKeyParamDto,
    @Body() { value, expectedUpdatedAt }: UpdateSettingDto,
  ): Promise<SettingDto> {
    const item = await this.settings.update({
      actor: toVerifiedActor(user),
      key,
      valueJson: JSON.stringify(value),
      // The RPC says "never saved" with an empty string.
      ...(expectedUpdatedAt !== undefined && {
        expectedUpdatedAt: expectedUpdatedAt ?? '',
      }),
    });
    const setting = toSettingDto(item);
    if (setting === undefined) {
      throw new NotFoundException(SETTING_REASONS.NOT_FOUND);
    }
    return setting;
  }
}
