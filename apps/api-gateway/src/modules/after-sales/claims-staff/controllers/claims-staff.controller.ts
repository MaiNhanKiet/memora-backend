import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import type { EmailCodeChallengeDto } from '../../../iam/guest-identity/dto/response/guest-email.response.dto';
import { toEmailCodeChallengeDto } from '../../../iam/guest-identity/mappers/guest-identity-http.mapper';
import { ClaimParamDto } from '../../claims/dto/claims.request.dto';
import { ClaimsStaffGrpcClient } from '../../clients/claims-staff-grpc.client';
import {
  ApiConfirmPlanDocs,
  ApiCountClaimsDocs,
  ApiCreateCounterClaimDocs,
  ApiEscalateClaimDocs,
  ApiGetClaimDocs,
  ApiHandBackDocs,
  ApiListClaimEventsDocs,
  ApiListClaimsDocs,
  ApiProposeResolutionDocs,
  ApiRecordAnswerDocs,
  ApiSendRequesterCodeDocs,
  ApiTakeRingDocs,
  ApiTriageClaimDocs,
} from '../docs/claims-staff.swagger';
import {
  CreateCounterClaimBodyDto,
  EscalateClaimBodyDto,
  HandBackBodyDto,
  ListClaimsQueryDto,
  ProposeResolutionBodyDto,
  RecordAnswerBodyDto,
  SendRequesterCodeBodyDto,
  TakeRingBodyDto,
  TriageClaimBodyDto,
} from '../dto/claims-staff.request.dto';
import type {
  ClaimEventDto,
  ClaimStageCountsDto,
  StaffClaimDto,
  StaffClaimListItemDto,
} from '../dto/claims-staff.response.dto';
import {
  toClaimEventDto,
  toProposedService,
  toStaffClaimDto,
  toStaffClaimListItemDto,
  toStageCountsDto,
} from '../mappers/claims-staff-http.mapper';

/** Whether a Manager has to decide is known by Commerce, which asks IAM again. */
@ApiTags('after-sales-claims-staff')
@Controller('admin/claims')
@RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
export class ClaimsStaffController {
  constructor(
    private readonly claims: ClaimsStaffGrpcClient,
    private readonly iam: IamGrpcClient,
  ) {}

  @Post('requester-codes')
  @HttpCode(HttpStatus.OK)
  @ApiSendRequesterCodeDocs()
  async sendRequesterCode(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { email }: SendRequesterCodeBodyDto,
  ): Promise<EmailCodeChallengeDto> {
    return toEmailCodeChallengeDto(
      await this.iam.sendRequesterCode({ staffUserId: user.userId, email }),
    );
  }

  @Post()
  @ApiCreateCounterClaimDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { requester, received, ...body }: CreateCounterClaimBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.create({
        actor: toVerifiedActor(user),
        serialNo: body.serialNo,
        requestedType: body.requestedType,
        description: body.description,
        requester: {
          challengeId: requester.challengeId,
          code: requester.code,
          fullName: requester.fullName,
          phone: requester.phone ?? undefined,
        },
        relation: body.relation ?? undefined,
        received: received
          ? {
              serialChecked: received.serialChecked,
              receivedCondition: received.receivedCondition,
            }
          : undefined,
        evidenceAssetIds: body.evidenceAssetIds ?? undefined,
      }),
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListClaimsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListClaimsQueryDto,
  ): Promise<SuccessResponse<StaffClaimListItemDto[]>> {
    const { data = [], pagination } = await this.claims.list({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
      search: query.search,
      waiting: query.waiting,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toStaffClaimListItemDto),
      pagination,
    });
  }

  @Get('stage-counts')
  @Header('Cache-Control', 'private, no-store')
  @ApiCountClaimsDocs()
  async counts(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<ClaimStageCountsDto> {
    return toStageCountsDto(
      await this.claims.counts({ actor: toVerifiedActor(user) }),
    );
  }

  @Get(':claimId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetClaimDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.get({ actor: toVerifiedActor(user), claimId }),
    );
  }

  @Get(':claimId/timeline')
  @Header('Cache-Control', 'private, no-store')
  @ApiListClaimEventsDocs()
  async events(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<ClaimEventDto[]> {
    const { items = [] } = await this.claims.events({
      actor: toVerifiedActor(user),
      claimId,
    });
    return items.map(toClaimEventDto);
  }

  @Post(':claimId/triage')
  @HttpCode(HttpStatus.OK)
  @ApiTriageClaimDocs()
  async triage(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body() { action, note }: TriageClaimBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.triage({
        actor: toVerifiedActor(user),
        claimId,
        action,
        note,
      }),
    );
  }

  @Post(':claimId/intake')
  @HttpCode(HttpStatus.OK)
  @ApiTakeRingDocs()
  async takeRing(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body()
    { serialChecked, receivedCondition, evidenceAssetIds }: TakeRingBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.takeRing({
        actor: toVerifiedActor(user),
        claimId,
        intake: { serialChecked, receivedCondition },
        evidenceAssetIds: evidenceAssetIds ?? undefined,
      }),
    );
  }

  @Post(':claimId/proposal')
  @HttpCode(HttpStatus.OK)
  @ApiProposeResolutionDocs()
  async propose(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body()
    { resolution, note, services, customerAgreed }: ProposeResolutionBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.propose({
        actor: toVerifiedActor(user),
        claimId,
        resolution,
        note,
        services: services?.map(toProposedService),
        customerAgreed,
      }),
    );
  }

  @Post(':claimId/consent')
  @HttpCode(HttpStatus.OK)
  @ApiRecordAnswerDocs()
  async recordAnswer(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body() { accepted, expectedAmountVnd, note }: RecordAnswerBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.recordAnswer({
        actor: toVerifiedActor(user),
        claimId,
        accepted,
        expectedAmountVnd:
          expectedAmountVnd == null ? undefined : String(expectedAmountVnd),
        note,
      }),
    );
  }

  @Post(':claimId/confirm-plan')
  @HttpCode(HttpStatus.OK)
  @ApiConfirmPlanDocs()
  async confirmPlan(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.confirmPlan({ actor: toVerifiedActor(user), claimId }),
    );
  }

  @Post(':claimId/escalate')
  @HttpCode(HttpStatus.OK)
  @ApiEscalateClaimDocs()
  async escalate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body() { reason }: EscalateClaimBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.escalate({
        actor: toVerifiedActor(user),
        claimId,
        reason,
      }),
    );
  }

  @Post(':claimId/handover')
  @HttpCode(HttpStatus.OK)
  @ApiHandBackDocs()
  async handBack(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { claimId }: ClaimParamDto,
    @Body() { ringChecked, note }: HandBackBodyDto,
  ): Promise<StaffClaimDto> {
    return toStaffClaimDto(
      await this.claims.handBack({
        actor: toVerifiedActor(user),
        claimId,
        ringChecked,
        note: note ?? undefined,
      }),
    );
  }
}
