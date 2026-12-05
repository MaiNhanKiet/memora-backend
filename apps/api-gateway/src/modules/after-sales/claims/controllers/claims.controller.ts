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
  UploadedFile,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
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
import {
  ClaimCustodyDto,
  ClaimIntakeDto,
  ClaimTimelineQueryDto,
  CloseClaimDto,
  RecordClaimDecisionDto,
} from '../dto/claim-resolution.dto';
import { MaintenanceEligibilityQueryDto } from '../../maintenance/dto/maintenance.dto';
import { ClaimOwnerAccessService } from '../services/claim-owner-access.service';
import { ClaimQueueAccessService } from '../services/claim-queue-access.service';

const decisionValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  forbidUnknownValues: true,
});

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
    @Query() query: MaintenanceEligibilityQueryDto,
  ) {
    const actor = await this.ownerAccess.actorFor(principal, guest);
    if (query.serviceCode !== undefined) {
      const result = await this.claims.maintenanceEligibility({
        actor,
        claimId,
        serviceCode: query.serviceCode,
      });
      return {
        ...result,
        coveredServices: result.coveredServices ?? [],
        excludedServices: result.excludedServices ?? [],
      };
    }
    return toEligibilityBody(
      await this.claims.getEligibility({
        claimId,
        adminScope: false,
        actor,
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
  async decide(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: unknown,
  ) {
    const actor = toVerifiedActor(principal);
    if (
      typeof body === 'object' &&
      body !== null &&
      'expectedDecisionVersion' in body
    ) {
      const input = (await decisionValidation.transform(body, {
        type: 'body',
        metatype: RecordClaimDecisionDto,
      })) as RecordClaimDecisionDto;
      return this.claims.recordClaimDecision({ ...input, claimId, actor });
    }
    const input = (await decisionValidation.transform(body, {
      type: 'body',
      metatype: DecideClaimDto,
    })) as DecideClaimDto;
    return this.claims.decide({ ...input, claimId, actor });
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

  @Post('admin/claims/:claimId/intake')
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 3_000_000, files: 1 } }),
  )
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiOperation({
    summary: 'AFTER-006 Record physical receipt of a claim ring',
  })
  receive(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: ClaimIntakeDto,
    @UploadedFile()
    file?: { readonly mimetype: string; readonly buffer: Buffer },
  ) {
    return this.claims.receiveClaimRing({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
      evidence: file
        ? { contentType: file.mimetype, bytes: file.buffer }
        : undefined,
    });
  }

  @Post('admin/claims/:claimId/custody-events')
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @ApiOperation({ summary: 'AFTER-009 Record transfer of custody' })
  move(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: ClaimCustodyDto,
  ) {
    return this.claims.recordClaimCustodyEvent({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Post('admin/claims/:claimId/close')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'AFTER-012 Close a resolved claim' })
  close(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: CloseClaimDto,
  ) {
    return this.claims.closeClaim({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('admin/claims/:claimId/timeline')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiOperation({ summary: 'AFTER-013 List the claim timeline' })
  async timeline(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Query() query: ClaimTimelineQueryDto,
  ) {
    return paginatedClaims(
      await this.claims.listClaimTimeline({
        ...query,
        claimId,
        actor: toVerifiedActor(principal),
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
