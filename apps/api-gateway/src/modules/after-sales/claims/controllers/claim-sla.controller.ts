import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
import {
  ApiCreateBusinessHoliday,
  ApiDeleteBusinessHoliday,
  ApiListBusinessHolidays,
  ApiPauseClaimSla,
  ApiResumeClaimSla,
  ApiUpdateClaimTargetCompletion,
} from '../docs/claim-sla.swagger';
import {
  ClaimSlaMilestoneParamDto,
  CreateBusinessHolidayDto,
  type CreatedBusinessHolidayDto,
  HOLIDAY_DATE_REGEX,
  PauseClaimSlaDto,
  UpdateClaimTargetCompletionDto,
} from '../dto/claim-sla.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';

class ListBusinessHolidaysQueryDto {
  @ApiPropertyOptional({ minimum: 2000, maximum: 2100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

/** MF04 5.3 SLA: Manager pause/resume and the business holiday calendar. All need CLAIM_DECIDE. */
@ApiTags('after-sales-claims')
@Controller()
export class ClaimSlaController {
  constructor(private readonly claims: ClaimsGrpcClient) {}

  @Post('admin/claims/:claimId/sla/:milestone/pause')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiPauseClaimSla()
  pause(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Param() params: ClaimSlaMilestoneParamDto,
    @Body() body: PauseClaimSlaDto,
  ) {
    return this.claims.pauseSla({
      claimId,
      milestone: params.milestone,
      reason: body.reason,
      actor: toVerifiedActor(principal),
    });
  }

  @Post('admin/claims/:claimId/sla/:milestone/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiResumeClaimSla()
  resume(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Param() params: ClaimSlaMilestoneParamDto,
  ) {
    return this.claims.resumeSla({
      claimId,
      milestone: params.milestone,
      actor: toVerifiedActor(principal),
    });
  }

  @Put('admin/claims/:claimId/target-completion')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiUpdateClaimTargetCompletion()
  updateTargetCompletion(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: UpdateClaimTargetCompletionDto,
  ) {
    return this.claims.updateTargetCompletion({
      claimId,
      requestId: body.requestId,
      targetCompletionAt: body.targetCompletionAt,
      reason: body.reason,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('admin/after-sales/holidays')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiListBusinessHolidays()
  async listHolidays(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListBusinessHolidaysQueryDto,
  ) {
    const result = await this.claims.listHolidays({
      year: query.year,
      actor: toVerifiedActor(principal),
    });
    return result.items ?? [];
  }

  @Post('admin/after-sales/holidays')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiCreateBusinessHoliday()
  async createHoliday(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: CreateBusinessHolidayDto,
  ): Promise<CreatedBusinessHolidayDto> {
    const { deliveryImpact, ...holiday } = await this.claims.createHoliday({
      ...body,
      actor: toVerifiedActor(principal),
    });
    // proto3 without loader defaults: a zero count or an empty list arrives absent.
    return {
      ...holiday,
      affectedDeliveryCount: deliveryImpact?.affectedDeliveryCount ?? 0,
      affectedOrderIds: deliveryImpact?.affectedOrderIds ?? [],
      affectedPickupCount: deliveryImpact?.affectedPickupCount ?? 0,
      affectedPickupOrderIds: deliveryImpact?.affectedPickupOrderIds ?? [],
    };
  }

  @Delete('admin/after-sales/holidays/:holiday')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiDeleteBusinessHoliday()
  deleteHoliday(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('holiday') holiday: string,
  ) {
    const actor = toVerifiedActor(principal);
    if (HOLIDAY_DATE_REGEX.test(holiday)) {
      return this.claims.deleteHoliday({ date: holiday, actor });
    }
    if (!isUuid(holiday)) {
      throw new BadRequestException('Holiday must be a uuid or YYYY-MM-DD');
    }
    return this.claims.deleteHoliday({ id: holiday, actor });
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
