import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import { ApiCreateChangeRequestDocs } from '../docs/change-request.swagger';
import {
  CreateChangeRequestRequestDto,
  type ChangeRequestResponseDto,
} from '../dto/change-request.dto';
import { toChangeRequestResponse } from '../mappers/change-request-http.mapper';

/** Customer side of the design change requests (PERSO-023). */
@ApiTags('design-change-requests')
@Controller('orders/:orderId/items/:ringItemId/change-requests')
@RequirePermissions(PERMISSIONS.DESIGN_CHANGE_REQUEST_OWN)
export class ChangeRequestsController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-023] POST /api/v1/orders/:orderId/items/:ringItemId/change-requests
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateChangeRequestDocs()
  async create(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: CreateChangeRequestRequestDto,
  ): Promise<ChangeRequestResponseDto> {
    return toChangeRequestResponse(
      await this.personalizationClient.createChangeRequest({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
        reason: body.reason,
        requestedChangesJson: JSON.stringify(body.requestedChanges),
      }),
    );
  }
}
