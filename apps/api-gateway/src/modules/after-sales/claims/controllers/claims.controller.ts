import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import {
  PERMISSIONS,
  type ClaimEligibility,
  type ClaimPageResult,
} from '@app/contracts';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
import {
  ApiAddOwnClaimEvidence,
  ApiCancelOwnClaim,
  ApiDecideClaim,
  ApiGetAdminClaimEligibility,
  ApiGetClaimEligibility,
  ApiGetOwnClaim,
  ApiInitiateClaimEvidenceUpload,
  ApiListClaimQueue,
  ApiListOwnClaims,
  ApiSubmitClaimOnBehalf,
  ApiSubmitOwnClaim,
  ApiTriageClaim,
} from '../docs/claims.swagger';
import {
  AddOwnClaimEvidenceDto,
  AdminSubmitClaimDto,
  CancelOwnClaimDto,
  DecideClaimDto,
  InitiateClaimEvidenceUploadDto,
  ListClaimQueueQueryDto,
  ListOwnClaimsQueryDto,
  SubmitOwnClaimDto,
  TriageClaimDto,
} from '../dto/claims.dto';
import { ClaimOwnerAccessService } from '../services/claim-owner-access.service';
import { ClaimQueueAccessService } from '../services/claim-queue-access.service';

function toEligibilityBody(eligibility: ClaimEligibility) {
  return { ...eligibility, plan: eligibility.plan ?? null };
}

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
    private readonly ownerAccess: ClaimOwnerAccessService,
  ) {}

  // Customer-side routes accept a signed-in user or a verified guest (`@AllowGuest` cannot
  // be combined with `@RequirePermissions`); ClaimOwnerAccessService checks CLAIM_SUBMIT_OWN.
  @Post('claims')
  @ApiSubmitOwnClaim()
  async submit(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: SubmitOwnClaimDto,
  ) {
    return this.claims.submit({
      ...body,
      actor: await this.ownerAccess.actorFor(principal, guest),
    });
  }

  @Post('admin/claims')
  @RequirePermissions(PERMISSIONS.CLAIM_CREATE_ON_BEHALF)
  @ApiSubmitClaimOnBehalf()
  submitOnBehalf(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: AdminSubmitClaimDto,
  ) {
    return this.claims.submitOnBehalf({
      ...body,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('claims')
  @ApiListOwnClaims()
  async listOwn(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: ListOwnClaimsQueryDto,
  ) {
    return paginatedClaims(
      await this.claims.listOwn({
        ...query,
        actor: await this.ownerAccess.actorFor(principal, guest),
      }),
    );
  }

  @Get('claims/:claimId/maintenance-eligibility')
  @Header('Cache-Control', 'no-store')
  @ApiGetClaimEligibility()
  async getEligibility(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    return toEligibilityBody(
      await this.claims.getEligibility({
        claimId,
        adminScope: false,
        actor: await this.ownerAccess.actorFor(principal, guest),
      }),
    );
  }

  @Get('admin/claims/:claimId/eligibility')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiGetAdminClaimEligibility()
  async getAdminEligibility(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    return toEligibilityBody(
      await this.claims.getEligibility({
        claimId,
        adminScope: true,
        actor: toVerifiedActor(principal),
      }),
    );
  }

  @Post('admin/claims/:claimId/decisions')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiDecideClaim()
  decide(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: DecideClaimDto,
  ) {
    return this.claims.decide({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('claims/:claimId')
  @Header('Cache-Control', 'no-store')
  @ApiGetOwnClaim()
  async getOwn(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    const claim = await this.claims.getOwn({
      claimId,
      actor: await this.ownerAccess.actorFor(principal, guest),
    });
    return {
      ...claim,
      timeline: claim.timeline ?? [],
      evidence: (claim.evidence ?? []).map((item) => ({
        ...item,
        photos: item.photos ?? [],
      })),
      evidenceRevision: claim.evidenceRevision ?? 0,
    };
  }

  @Post('claims/:claimId/evidence/uploads')
  @Header('Cache-Control', 'no-store')
  @ApiInitiateClaimEvidenceUpload()
  async initiateEvidenceUpload(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: InitiateClaimEvidenceUploadDto,
  ) {
    const upload = await this.claims.initiateEvidenceUpload({
      ...body,
      claimId,
      actor: await this.ownerAccess.actorFor(principal, guest),
    });
    return { ...upload, uploadHeaders: upload.uploadHeaders ?? {} };
  }

  @Post('claims/:claimId/evidence')
  @ApiAddOwnClaimEvidence()
  async addEvidence(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: AddOwnClaimEvidenceDto,
  ) {
    return this.claims.addEvidence({
      ...body,
      claimId,
      actor: await this.ownerAccess.actorFor(principal, guest),
    });
  }

  @Post('claims/:claimId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelOwnClaim()
  async cancel(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: CancelOwnClaimDto,
  ) {
    return this.claims.cancel({
      ...body,
      claimId,
      actor: await this.ownerAccess.actorFor(principal, guest),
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
  @ApiTriageClaim()
  async triage(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: TriageClaimDto,
  ) {
    // CLAIM_INTAKE or CLAIM_DECIDE (one of the two), same rule as the queue.
    await this.queueAccess.assertAllowed(principal);
    return this.claims.triage({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }
}
