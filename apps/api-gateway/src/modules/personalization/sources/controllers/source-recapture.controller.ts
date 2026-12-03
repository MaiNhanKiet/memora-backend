import {
  Body,
  Controller,
  Get,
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
import {
  ApiApproveRecaptureDocs,
  ApiListOrderSourcesForReviewDocs,
} from '../docs/source-recapture.swagger';
import { ApproveRecaptureRequestDto } from '../dto/approve-recapture.request.dto';
import type { PersonalizationSourceResponseDto } from '../dto/personalization-source.response.dto';
import type { SourceProcessingResponseDto } from '../dto/source-processing.response.dto';
import { toPersonalizationSourceListResponse } from '../mappers/personalization-source-http.mapper';
import { toSourceProcessingResponse } from '../mappers/source-processing-http.mapper';

/** Manager only: kept apart from the customer routes, which need another permission. */
@ApiTags('personalization-sources')
@Controller('admin')
@RequirePermissions(PERMISSIONS.DESIGN_REVIEW)
export class SourceRecaptureController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-042] GET /api/v1/admin/orders/:orderId/personalization-sources
  @Get('orders/:orderId/personalization-sources')
  @ApiListOrderSourcesForReviewDocs()
  async listOrderSources(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<PersonalizationSourceResponseDto[]> {
    const response = await this.personalizationClient.listOrderSourcesForReview(
      { actor: toVerifiedActor(principal), orderId },
    );
    return toPersonalizationSourceListResponse(response);
  }

  // [PERSO-041] POST /api/v1/admin/personalization-sources/:sourceId/recapture
  @Post('personalization-sources/:sourceId/recapture')
  @HttpCode(HttpStatus.OK)
  @ApiApproveRecaptureDocs()
  async approveRecapture(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sourceId', ParseUUIDPipe) sourceId: string,
    @Body() body: ApproveRecaptureRequestDto,
  ): Promise<SourceProcessingResponseDto> {
    const response =
      await this.personalizationClient.approveFingerprintRecapture({
        actor: toVerifiedActor(principal),
        sourceId,
        reason: body.reason,
      });
    return toSourceProcessingResponse(response);
  }
}
