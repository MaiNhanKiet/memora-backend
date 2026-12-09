import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS, SYSTEM_CONFIGURATION_NOT_FOUND } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PlatformConfigurationGrpcClient } from '../../clients/platform-configuration-grpc.client';
import {
  ApiListSystemConfigurationHistory,
  ApiListSystemConfigurations,
  ApiUpdateSystemConfiguration,
} from '../docs/system-configurations.swagger';
import {
  ListSystemConfigurationsQueryDto,
  SystemConfigurationKeyParamDto,
  UpdateSystemConfigurationDto,
  type SystemConfigurationDto,
  type SystemConfigurationVersionDto,
} from '../dto/system-configuration.dto';
import {
  toSystemConfigurationDto,
  toSystemConfigurationVersionDto,
} from '../mappers/system-configuration-http.mapper';

/**
 * Plan A3: central system configurations (Experience platform). Managers read them
 * (DELIVERY_ASSIGN, as the former operational settings); only an Admin changes them.
 */
@ApiTags('platform-system-configurations')
@Controller('admin/system-configurations')
export class SystemConfigurationsController {
  constructor(private readonly client: PlatformConfigurationGrpcClient) {}

  @Get()
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiListSystemConfigurations()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListSystemConfigurationsQueryDto,
  ): Promise<SystemConfigurationDto[]> {
    const { items = [] } = await this.client.list({
      actor: toVerifiedActor(user),
      ...(query.group && { group: query.group }),
    });
    return items.flatMap((item) => toSystemConfigurationDto(item) ?? []);
  }

  @Put(':key')
  @RequirePermissions(PERMISSIONS.SYSTEM_SETTINGS_MANAGE)
  @ApiUpdateSystemConfiguration()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() params: SystemConfigurationKeyParamDto,
    @Body() body: UpdateSystemConfigurationDto,
  ): Promise<SystemConfigurationDto> {
    const item = await this.client.update({
      actor: toVerifiedActor(user),
      key: params.key,
      valueJson: JSON.stringify(body.value),
      expectedVersion: body.expectedVersion,
      requestId: body.requestId,
    });
    const setting = toSystemConfigurationDto(item);
    if (!setting) throw new NotFoundException(SYSTEM_CONFIGURATION_NOT_FOUND);
    return setting;
  }

  @Get(':key/history')
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiListSystemConfigurationHistory()
  async history(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() params: SystemConfigurationKeyParamDto,
  ): Promise<SystemConfigurationVersionDto[]> {
    const { items = [] } = await this.client.history({
      actor: toVerifiedActor(user),
      key: params.key,
    });
    return items.map(toSystemConfigurationVersionDto);
  }
}
