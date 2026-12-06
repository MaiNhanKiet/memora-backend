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
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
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
  ApiAuthorizeClaimRefund,
  ApiCloseClaim,
  ApiCreateClaimHandbackSession,
  ApiRecordClaimQc,
  ApiDecideClaim,
  ApiGetAdminClaimEligibility,
  ApiGetClaimEligibility,
  ApiGetClaimTimeline,
  ApiGetOwnClaim,
  ApiGetOwnClaimHandbackSession,
  ApiInitiateStaffClaimEvidenceUpload,
  ApiInitiateClaimEvidenceUpload,
  ApiListClaimQueue,
  ApiListOwnClaims,
  ApiRecordClaimCustodyEvent,
  ApiRecordClaimIntake,
  ApiStartClaimRepair,
  ApiSubmitClaimOnBehalf,
  ApiSubmitOwnClaim,
  ApiTriageClaim,
} from '../docs/claims.swagger';
import {
  AddOwnClaimEvidenceDto,
  AuthorizeClaimRefundDto,
  CloseClaimDto,
  CreateClaimHandbackSessionDto,
  RecordClaimQcDto,
  AdminSubmitClaimDto,
  CancelOwnClaimDto,
  DecideClaimDto,
  InitiateClaimEvidenceUploadDto,
  RecordClaimCustodyEventDto,
  RecordClaimIntakeDto,
  StartClaimRepairDto,
  ListClaimQueueQueryDto,
  ListOwnClaimsQueryDto,
  SubmitOwnClaimDto,
  TriageClaimDto,
} from '../dto/claims.dto';
import {
  ClaimCustodyDto,
  ClaimIntakeDto,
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

  @Get('claims/:claimId/handback-session')
  @Header('Cache-Control', 'no-store')
  @ApiGetOwnClaimHandbackSession()
  async getOwnHandbackSession(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    return this.claims.getOwnHandbackSession({
      claimId,
      actor: await this.ownerAccess.actorFor(principal, guest),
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

  /** Staff variant of AFTER-021 for ring intake photos. */
  @Post('admin/claims/:claimId/evidence/uploads')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @ApiInitiateStaffClaimEvidenceUpload()
  async initiateStaffEvidenceUpload(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: InitiateClaimEvidenceUploadDto,
  ) {
    const upload = await this.claims.initiateStaffEvidenceUpload({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
    return { ...upload, uploadHeaders: upload.uploadHeaders ?? {} };
  }

  @Post('admin/claims/:claimId/intake')
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 3_000_000, files: 1 } }),
  )
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiRecordClaimIntake()
  async recordIntake(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: RecordClaimIntakeDto | ClaimIntakeDto,
    @UploadedFile()
    file?: { readonly mimetype: string; readonly buffer: Buffer },
  ) {
    const actor = toVerifiedActor(principal);
    if (body && typeof body === 'object' && 'purpose' in body) {
      const command = (await decisionValidation.transform(body, {
        type: 'body',
        metatype: ClaimIntakeDto,
      })) as ClaimIntakeDto;
      return this.claims.receiveClaimRing({
        ...command,
        claimId,
        actor,
        evidence: file
          ? { contentType: file.mimetype, bytes: file.buffer }
          : undefined,
      });
    }
    const command = (await decisionValidation.transform(body, {
      type: 'body',
      metatype: RecordClaimIntakeDto,
    })) as RecordClaimIntakeDto;
    return this.claims.recordIntake({ ...command, claimId, actor });
  }

  @Post('admin/claims/:claimId/custody-events')
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @ApiRecordClaimCustodyEvent()
  async recordCustodyEvent(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: RecordClaimCustodyEventDto | ClaimCustodyDto,
  ) {
    const actor = toVerifiedActor(principal);
    if (body && typeof body === 'object' && 'action' in body) {
      const command = (await decisionValidation.transform(body, {
        type: 'body',
        metatype: ClaimCustodyDto,
      })) as ClaimCustodyDto;
      return this.claims.recordCustodyEvent({ ...command, claimId, actor });
    }
    const command = (await decisionValidation.transform(body, {
      type: 'body',
      metatype: RecordClaimCustodyEventDto,
    })) as RecordClaimCustodyEventDto;
    return this.claims.recordCustodyEvent({ ...command, claimId, actor });
  }

  @Post('admin/claims/:claimId/work-orders')
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiStartClaimRepair()
  startRepair(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: StartClaimRepairDto,
  ) {
    return this.claims.startRepair({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Get('admin/claims/:claimId/timeline')
  @Header('Cache-Control', 'no-store')
  @ApiGetClaimTimeline()
  async getTimeline(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    // CLAIM_INTAKE or CLAIM_DECIDE (one of the two), same rule as the queue.
    await this.queueAccess.assertAllowed(principal);
    const timeline = await this.claims.getTimeline({
      claimId,
      actor: toVerifiedActor(principal),
    });
    return {
      ...timeline,
      events: (timeline.events ?? []).map((event) => ({
        ...event,
        photos: event.photos ?? [],
      })),
      custody: timeline.custody ?? [],
      workOrders: timeline.workOrders ?? [],
      qcResults: timeline.qcResults ?? [],
      handovers: timeline.handovers ?? [],
    };
  }

  @Post('admin/claims/:claimId/refund-authorization')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiAuthorizeClaimRefund()
  authorizeRefund(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: AuthorizeClaimRefundDto,
  ) {
    return this.claims.authorizeRefund({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Post('admin/claims/:claimId/qc')
  @RequirePermissions(PERMISSIONS.FINAL_QC)
  @ApiRecordClaimQc()
  recordQc(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: RecordClaimQcDto,
  ) {
    return this.claims.recordQc({
      ...body,
      claimId,
      uploadIds: body.uploadIds ?? [],
      actor: toVerifiedActor(principal),
    });
  }

  @Post('admin/claims/:claimId/handback-sessions')
  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @ApiCreateClaimHandbackSession()
  createHandbackSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: CreateClaimHandbackSessionDto,
  ) {
    return this.claims.createHandbackSession({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Post('admin/claims/:claimId/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CLAIM_DECIDE)
  @ApiCloseClaim()
  close(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: CloseClaimDto,
  ) {
    return this.claims.close({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }
}
