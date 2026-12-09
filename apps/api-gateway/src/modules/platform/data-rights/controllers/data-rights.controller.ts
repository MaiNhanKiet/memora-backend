import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import { ExperienceDataRightsGrpcClient } from '../../clients/data-rights-grpc.client';
import {
  AdminDataRightsCaseDto,
  DecideDataRightsDto,
  ListDataRightsRequestsQueryDto,
  SubmitDataRightsDto,
  SubmittedDataRightsCaseDto,
} from '../dto/data-rights.dto';

@ApiTags('data-rights')
@Controller()
export class DataRightsController {
  constructor(
    private readonly cases: ExperienceDataRightsGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @AllowGuest({ verified: true })
  @ApiAllowGuest({ verified: true })
  @Header('Cache-Control', 'private, no-store')
  @Post('data-rights/requests')
  @ApiOperation({
    summary: 'Submit a data rights request for your own customer identity',
  })
  @ApiSuccessResponse({ status: 201, type: SubmittedDataRightsCaseDto })
  async submit(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: SubmitDataRightsDto,
  ) {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.DATA_RIGHTS_REQUEST_OWN,
      ]))
    ) {
      throw new ForbiddenException(
        'Data rights request permission is required',
      );
    }
    return this.cases.submit({
      ...body,
      actor: toActorFromUserOrGuest(user, guest),
    });
  }

  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.DATA_RIGHTS_PROCESS)
  @Header('Cache-Control', 'private, no-store')
  @Get('admin/data-rights/requests')
  @ApiOperation({ summary: 'List the administrator data rights queue' })
  @ApiSuccessResponse({
    type: AdminDataRightsCaseDto,
    isArray: true,
    paginated: true,
  })
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDataRightsRequestsQueryDto,
  ) {
    const actor = toVerifiedActor(user);
    const { items, total } = await this.cases.list({ ...query, actor });
    return toPaginatedSuccessResponse({
      data: [...(items ?? [])],
      pagination: { page: query.page, limit: query.limit, total: total ?? 0 },
    });
  }

  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.DATA_RIGHTS_PROCESS)
  @Header('Cache-Control', 'private, no-store')
  @Get('admin/data-rights/requests/:caseId')
  @ApiOperation({ summary: 'Read a data rights case and its decision history' })
  @ApiSuccessResponse({ type: AdminDataRightsCaseDto })
  get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('caseId', ParseUUIDPipe) caseId: string,
  ) {
    return this.cases.get({ caseId, actor: toVerifiedActor(user) });
  }

  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.DATA_RIGHTS_PROCESS)
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(200)
  @Post('admin/data-rights/requests/:caseId/decisions')
  @ApiOperation({
    summary:
      'Record identity verification, a decision or a hold, or start the execution',
    description:
      'START queues the background execution (from APPROVED, or again from FAILED); progress is in `execution`. 503 when the execution queue is not configured.',
  })
  @ApiSuccessResponse({ type: AdminDataRightsCaseDto })
  @ApiResponse({
    status: 409,
    description: 'The decision or supplied case revision is no longer valid.',
  })
  @ApiResponse({
    status: 503,
    description: 'START: the execution queue is not configured.',
  })
  decide(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('caseId', ParseUUIDPipe) caseId: string,
    @Body() body: DecideDataRightsDto,
  ) {
    return this.cases.decide({ ...body, caseId, actor: toVerifiedActor(user) });
  }
}
