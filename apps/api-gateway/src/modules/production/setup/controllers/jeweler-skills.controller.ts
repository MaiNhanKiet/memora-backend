import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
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
  ApiListJewelerSkills,
  ApiUpsertJewelerSkill,
} from '../docs/production-setup.swagger';
import {
  JewelerSkillsQueryDto,
  UpsertJewelerSkillDto,
} from '../dto/production-setup.dto';

@ApiTags('production-setup')
@Controller('admin/production/jeweler-skills')
export class JewelerSkillsController {
  constructor(private readonly setup: ProductionSetupGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @ApiListJewelerSkills()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: JewelerSkillsQueryDto,
  ) {
    const result = await this.setup.listJewelerSkills({
      actor: toVerifiedActor(user),
      jewelerId: query.jewelerId?.toLowerCase(),
      skillCode: query.skillCode,
      active: query.active,
      effectiveOnly: query.effectiveOnly,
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

  @Put(':jewelerId')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @ApiUpsertJewelerSkill()
  upsert(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('jewelerId', ParseUUIDPipe) jewelerId: string,
    @Body() body: UpsertJewelerSkillDto,
  ) {
    return this.setup.upsertJewelerSkill({
      actor: toVerifiedActor(user),
      jewelerId: jewelerId.toLowerCase(),
      skillCode: body.skillCode,
      level: body.level,
      active: body.active,
      expiresAt: body.expiresAt,
      notes: body.notes,
      expectedUpdatedAt: body.expectedUpdatedAt,
    });
  }
}
