import { Body, Controller, Get, Header, Param, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS, type OperationalSetting } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { DeliveryGrpcClient } from '../../clients/delivery-grpc.client';
import {
  ApiListOperationalSettings,
  ApiUpdateOperationalSetting,
} from '../docs/operational-settings.swagger';
import {
  OperationalSettingKeyParamDto,
  UpdateOperationalSettingDto,
} from '../dto/operational-setting.dto';

function toPublicSetting(setting: OperationalSetting) {
  return {
    key: setting.key,
    value: setting.value,
    updatedAt: setting.updatedAt,
    ...(setting.updatedByUserId
      ? { updatedByUserId: setting.updatedByUserId }
      : {}),
  };
}

/** B3, B8: Managers read the settings (DELIVERY_ASSIGN); only an Admin changes them. */
@ApiTags('fulfillment-operational-settings')
@Controller('admin/operational-settings')
export class OperationalSettingsController {
  constructor(private readonly client: DeliveryGrpcClient) {}

  @Get()
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiListOperationalSettings()
  async list(@CurrentUser() user: AuthenticatedPrincipal) {
    const { settings = [] } = await this.client.listOperationalSettings({
      actor: toVerifiedActor(user),
    });
    return settings.map(toPublicSetting);
  }

  @Patch(':key')
  @RequirePermissions(PERMISSIONS.SYSTEM_SETTINGS_MANAGE)
  @ApiUpdateOperationalSetting()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() params: OperationalSettingKeyParamDto,
    @Body() body: UpdateOperationalSettingDto,
  ) {
    const setting = await this.client.updateOperationalSetting({
      actor: toVerifiedActor(user),
      key: params.key,
      requestId: body.requestId,
      value: body.value,
      expectedUpdatedAt: body.expectedUpdatedAt,
    });
    return toPublicSetting(setting);
  }
}
