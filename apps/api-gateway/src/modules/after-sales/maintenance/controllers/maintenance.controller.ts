import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import {
  DEFAULT_SUCCESS_MESSAGE,
  SkipResponseTransform,
  type ApiResponse,
} from '@app/common';
import { PERMISSIONS, type PurchasedMaintenancePlan } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
import {
  ApiEnsureMaintenancePlan,
  ApiListMaintenancePlans,
} from '../docs/maintenance.swagger';
import {
  EnsurePurchasedMaintenancePlanDto,
  ListPurchasedMaintenancePlansDto,
} from '../dto/maintenance.dto';

@ApiTags('after-sales-maintenance')
@Controller()
export class MaintenanceController {
  constructor(private readonly claims: ClaimsGrpcClient) {}

  @Get('admin/maintenance-plans')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiListMaintenancePlans()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListPurchasedMaintenancePlansDto,
  ) {
    const { items, page, limit, total } =
      await this.claims.listMaintenancePlans({
        ...query,
        actor: toVerifiedActor(user),
      });
    return toPaginatedSuccessResponse({
      data: items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  @Post('admin/maintenance-plans')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @SkipResponseTransform()
  @ApiEnsureMaintenancePlan()
  async ensure(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: EnsurePurchasedMaintenancePlanDto,
    @Res() response: Response<ApiResponse<PurchasedMaintenancePlan>>,
  ) {
    const result = await this.claims.ensureMaintenancePlan({
      ringItemId: body.ringItemId,
      actor: toVerifiedActor(user),
    });
    const statusCode = result.created ? HttpStatus.CREATED : HttpStatus.OK;
    response.status(statusCode).json({
      statusCode,
      message: DEFAULT_SUCCESS_MESSAGE,
      data: result.plan,
    });
  }
}
