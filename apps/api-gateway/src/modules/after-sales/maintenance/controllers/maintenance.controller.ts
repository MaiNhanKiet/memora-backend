import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  AllowGuest,
  DEFAULT_SUCCESS_MESSAGE,
  SkipResponseTransform,
  type ApiResponse,
} from '@app/common';
import { PERMISSIONS, type PurchasedMaintenancePlan } from '@app/contracts';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
import {
  ApiEnsureMaintenancePlan,
  ApiListMaintenancePlans,
  ApiMaintenanceEligibility,
} from '../docs/maintenance.swagger';
import {
  EnsurePurchasedMaintenancePlanDto,
  ListPurchasedMaintenancePlansDto,
  MaintenanceEligibilityQueryDto,
} from '../dto/maintenance.dto';

@ApiTags('after-sales-maintenance')
@Controller()
export class MaintenanceController {
  constructor(
    private readonly claims: ClaimsGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @Get('claims/:claimId/maintenance-eligibility')
  @AllowGuest({ verified: true })
  @ApiMaintenanceEligibility()
  async eligibility(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Query() query: MaintenanceEligibilityQueryDto,
  ) {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_SUBMIT_OWN,
      ]))
    ) {
      throw new ForbiddenException('Claim access is forbidden');
    }
    const result = await this.claims.maintenanceEligibility({
      actor: toActorFromUserOrGuest(user, guest),
      claimId,
      serviceCode: query.serviceCode,
    });
    return {
      ...result,
      coveredServices: result.coveredServices ?? [],
      excludedServices: result.excludedServices ?? [],
    };
  }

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
