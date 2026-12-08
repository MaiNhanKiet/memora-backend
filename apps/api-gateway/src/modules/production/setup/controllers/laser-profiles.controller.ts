import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import {
  ApiApproveLaserProfile,
  ApiCreateLaserProfile,
  ApiListLaserProfiles,
} from '../docs/production-setup.swagger';
import {
  ApproveLaserProfileDto,
  CreateLaserProfileDto,
  LaserProfilesQueryDto,
} from '../dto/production-setup.dto';

@ApiTags('production-setup')
@Controller('admin/production/laser-profiles')
export class LaserProfilesController {
  constructor(private readonly setup: ProductionSetupGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiListLaserProfiles()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: LaserProfilesQueryDto,
  ) {
    const result = await this.setup.listLaserProfiles({
      actor: toVerifiedActor(user),
      code: query.code,
      materialId: query.materialId?.toLowerCase(),
      machineCode: query.machineCode,
      personalizationType: query.personalizationType,
      status: query.status,
      page: query.page,
      limit: query.limit,
    });
    return toPaginatedSuccessResponse({
      data: result.items ?? [],
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total ?? 0,
      },
    });
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiCreateLaserProfile()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateLaserProfileDto,
  ) {
    return this.setup.createLaserProfile({
      ...body,
      materialId: body.materialId.toLowerCase(),
      actor: toVerifiedActor(user),
    });
  }

  @Post(':profileId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiApproveLaserProfile()
  approve(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('profileId', ParseUUIDPipe) profileId: string,
    @Body() body: ApproveLaserProfileDto,
  ) {
    return this.setup.approveLaserProfile({
      actor: toVerifiedActor(user),
      profileId,
      expectedUpdatedAt: body?.expectedUpdatedAt,
    });
  }
}
