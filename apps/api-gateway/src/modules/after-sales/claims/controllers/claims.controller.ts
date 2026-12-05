import {
  Body,
  Controller,
  Get,
  HttpCode,
  Header,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { AllowGuest } from '@app/common';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { PERMISSIONS, type ClaimPageResult } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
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
  SubmitClaimOnBehalfDto,
  SubmitOwnClaimDto,
  TriageClaimDto,
} from '../dto/claims.dto';
import { ClaimQueueAccessService } from '../services/claim-queue-access.service';

import {
  ClaimCustodyDto,
  ClaimEvidenceUploadsDto,
  ClaimIntakeDto,
  ClaimTimelineQueryDto,
  CloseClaimDto,
  RecordClaimDecisionDto,
} from '../dto/claim-resolution.dto';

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
  @AllowGuest({ verified: true })
  @ApiSubmitOwnClaim()
  async submit(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: SubmitOwnClaimDto,
  ) {
    await this.queueAccess.assertCustomerAllowed(principal);
    return this.claims.submit({
      ...body,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }

  @Get('claims')
  @AllowGuest({ verified: true })
  @ApiListOwnClaims()
  async listOwn(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: ListOwnClaimsQueryDto,
  ) {
    await this.queueAccess.assertCustomerAllowed(principal);
    return paginatedClaims(
      await this.claims.listOwn({
        ...query,
        actor: toActorFromUserOrGuest(principal, guest),
      }),
    );
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('claims/:claimId')
  @AllowGuest({ verified: true })
  @ApiGetOwnClaim()
  async getOwn(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    await this.queueAccess.assertCustomerAllowed(principal);
    const claim = await this.claims.getOwn({
      claimId,
      actor: toActorFromUserOrGuest(principal, guest),
    });
    return {
      ...claim,
      timeline: claim.timeline ?? [],
      evidence: claim.evidence ?? [],
    };
  }

  @Post('claims/:claimId/evidence')
  @AllowGuest({ verified: true })
  @ApiAddOwnClaimEvidence()
  async addEvidence(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: AddOwnClaimEvidenceDto,
  ) {
    await this.queueAccess.assertCustomerAllowed(principal);
    return this.claims.addEvidence({
      ...body,
      evidenceNote: body.evidenceNote ?? '',
      claimId,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }

  @Post('admin/claims')
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.CLAIM_CREATE_ON_BEHALF)
  @ApiSubmitOwnClaim()
  submitOnBehalf(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() { customerVerifiedInStore, ...body }: SubmitClaimOnBehalfDto,
  ) {
    return this.claims.submitOnBehalf({
      claim: { ...body, actor: toVerifiedActor(principal) },
      customerVerifiedInStore,
    });
  }

  @Header('Cache-Control', 'private, no-store')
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

  @Post('claims/:claimId/evidence/uploads')
  @AllowGuest({ verified: true })
  @ApiOperation({ summary: 'Prepare private photo uploads for a claim' })
  async prepareEvidence(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: ClaimEvidenceUploadsDto,
  ) {
    await this.queueAccess.assertCustomerAllowed(principal);
    return this.claims.createClaimEvidenceUploads({
      ...body,
      claimId,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }

  @Post('admin/claims/:claimId/decisions')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'AFTER-008 Record a versioned claim decision' })
  decide(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: RecordClaimDecisionDto,
  ) {
    return this.claims.recordClaimDecision({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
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
