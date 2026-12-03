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
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS, type ClaimPageResult } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ClaimsGrpcClient } from '../clients/claims-grpc.client';
import {
  ApiAddOwnClaimEvidence,
  ApiGetOwnClaim,
  ApiListClaimQueue,
  ApiListOwnClaims,
  ApiSubmitOwnClaim,
  ApiTriageClaim,
} from '../docs/claims.swagger';
import {
  AddOwnClaimEvidenceDto,
  ListClaimQueueQueryDto,
  ListOwnClaimsQueryDto,
  SubmitOwnClaimDto,
  TriageClaimDto,
} from '../dto/claims.dto';
import { ClaimQueueAccessService } from '../services/claim-queue-access.service';

function paginatedClaims<T>({ items, page, limit, total }: ClaimPageResult<T>) {
  return toPaginatedSuccessResponse({
    data: items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

@ApiTags('after-sales-claims')
@Controller()
export class ClaimsController {
  constructor(
    private readonly claims: ClaimsGrpcClient,
    private readonly queueAccess: ClaimQueueAccessService,
  ) {}

  @Post('claims')
  @Roles('CUSTOMER')
  @RequirePermissions(PERMISSIONS.CLAIM_SUBMIT_OWN)
  @ApiSubmitOwnClaim()
  submit(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: SubmitOwnClaimDto,
  ) {
    return this.claims.submit({ ...body, actor: toVerifiedActor(principal) });
  }

  @Get('claims')
  @Roles('CUSTOMER')
  @RequirePermissions(PERMISSIONS.CLAIM_SUBMIT_OWN)
  @ApiListOwnClaims()
  async listOwn(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListOwnClaimsQueryDto,
  ) {
    return paginatedClaims(
      await this.claims.listOwn({
        ...query,
        actor: toVerifiedActor(principal),
      }),
    );
  }

  @Get('claims/:claimId')
  @Roles('CUSTOMER')
  @RequirePermissions(PERMISSIONS.CLAIM_SUBMIT_OWN)
  @ApiGetOwnClaim()
  async getOwn(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    const claim = await this.claims.getOwn({
      claimId,
      actor: toVerifiedActor(principal),
    });
    return {
      ...claim,
      timeline: claim.timeline ?? [],
      evidence: claim.evidence ?? [],
    };
  }

  @Post('claims/:claimId/evidence')
  @Roles('CUSTOMER')
  @RequirePermissions(PERMISSIONS.CLAIM_SUBMIT_OWN)
  @ApiAddOwnClaimEvidence()
  addEvidence(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: AddOwnClaimEvidenceDto,
  ) {
    return this.claims.addEvidence({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('admin/claims')
  @ApiListClaimQueue()
  async listQueue(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListClaimQueueQueryDto,
  ) {
    await this.queueAccess.assertAllowed(principal);
    return paginatedClaims(
      await this.claims.listQueue({
        actor: toVerifiedActor(principal),
        status: query.status,
        claimType: query.type,
        page: query.page,
        limit: query.limit,
      }),
    );
  }

  @Post('admin/claims/:claimId/triage')
  @HttpCode(HttpStatus.OK)
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiTriageClaim()
  triage(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: TriageClaimDto,
  ) {
    return this.claims.triage({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }
}
