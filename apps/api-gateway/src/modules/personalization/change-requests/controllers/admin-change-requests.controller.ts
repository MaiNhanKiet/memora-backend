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
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiDecideChangeRequestDocs,
  ApiListChangeRequestsDocs,
} from '../docs/change-request.swagger';
import {
  DecideChangeRequestRequestDto,
  ListChangeRequestsQueryDto,
  type ChangeRequestResponseDto,
} from '../dto/change-request.dto';
import { toChangeRequestResponse } from '../mappers/change-request-http.mapper';

/** Manager side of the design change requests (PERSO-024, PERSO-025). */
@ApiTags('design-change-requests')
@Controller('admin/design/change-requests')
@RequirePermissions(PERMISSIONS.DESIGN_CHANGE_APPROVE)
export class AdminChangeRequestsController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-024] GET /api/v1/admin/design/change-requests
  @Get()
  @ApiListChangeRequestsDocs()
  async list(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListChangeRequestsQueryDto,
  ) {
    const result = await this.personalizationClient.listChangeRequests({
      actor: toVerifiedActor(principal),
      status: query.status,
      orderId: query.orderId,
      page: query.page,
      limit: query.limit,
    });
    return toPaginatedSuccessResponse({
      data: result.items.map(toChangeRequestResponse),
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      },
    });
  }

  // [PERSO-025] POST /api/v1/admin/design/change-requests/:changeRequestId/decide
  @Post(':changeRequestId/decide')
  @HttpCode(HttpStatus.OK)
  @ApiDecideChangeRequestDocs()
  async decide(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('changeRequestId', ParseUUIDPipe) changeRequestId: string,
    @Body() body: DecideChangeRequestRequestDto,
  ): Promise<ChangeRequestResponseDto> {
    return toChangeRequestResponse(
      await this.personalizationClient.decideChangeRequest({
        actor: toVerifiedActor(principal),
        changeRequestId,
        decision: body.decision,
        note: body.note,
      }),
    );
  }
}
