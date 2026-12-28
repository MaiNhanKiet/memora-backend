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
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import type { EngravingWaveDto } from '../../../personalization/engraving-sources/dto/engraving-wave.dto';
import { toEngravingWaveDto } from '../../../personalization/engraving-sources/mappers/engraving-sources-http.mapper';
import { QuoteGrpcClient } from '../../clients/quote-grpc.client';
import {
  ApiAssessQuoteRequestDocs,
  ApiDrawQuoteWaveDocs,
  ApiGetQuoteRequestDocs,
  ApiListQuoteRequestsDocs,
  ApiPreviewQuoteDocs,
  ApiReturnQuoteRequestDocs,
  ApiSendQuoteDocs,
} from '../docs/quotes.swagger';
import {
  AssessQuoteRequestBodyDto,
  ListQuoteRequestsQueryDto,
  QuoteDraftBodyDto,
  ReturnQuoteRequestBodyDto,
} from '../dto/quotes.request.dto';
import type {
  AdminQuoteRequestDto,
  QuotePreviewDto,
} from '../dto/quotes.response.dto';
import {
  toDraftFields,
  toPricingDto,
  toQuotePreviewDto,
  toReviewDto,
} from '../mappers/quotes-http.mapper';

/**
 * A Jeweler and a Manager share the two reads. Who may not see money is answered by another method
 * of Commerce, which never loads an amount into its answer.
 */
@ApiTags('design-admin')
@Controller('admin/quote-requests')
export class AdminQuoteRequestsController {
  constructor(
    private readonly quotes: QuoteGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @Get()
  @RequireAnyPermissions(PERMISSIONS.QUOTE_ASSESS, PERMISSIONS.QUOTE_APPROVE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListQuoteRequestsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListQuoteRequestsQueryDto,
  ): Promise<SuccessResponse<AdminQuoteRequestDto[]>> {
    const request = {
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      stage: query.stage,
    };
    if (await this.seesMoney(user)) {
      const { data = [], pagination } =
        await this.quotes.listQuotePricings(request);
      return toPaginatedSuccessResponse({
        data: data.map(toPricingDto),
        pagination,
      });
    }
    const { data = [], pagination } =
      await this.quotes.listQuoteReviews(request);
    return toPaginatedSuccessResponse({
      data: data.map(toReviewDto),
      pagination,
    });
  }

  @Get(':requestId')
  @RequireAnyPermissions(PERMISSIONS.QUOTE_ASSESS, PERMISSIONS.QUOTE_APPROVE)
  @Header('Cache-Control', 'private, no-store')
  @ApiGetQuoteRequestDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<AdminQuoteRequestDto> {
    const request = { actor: toVerifiedActor(user), requestId };
    return (await this.seesMoney(user))
      ? toPricingDto(await this.quotes.getQuotePricing(request))
      : toReviewDto(await this.quotes.getQuoteReview(request));
  }

  @Get(':requestId/waves/:zoneCode')
  @RequireAnyPermissions(PERMISSIONS.QUOTE_ASSESS, PERMISSIONS.QUOTE_APPROVE)
  @Header('Cache-Control', 'private, no-store')
  @ApiDrawQuoteWaveDocs()
  async drawWave(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Param('zoneCode') zoneCode: string,
  ): Promise<EngravingWaveDto> {
    const actor = toVerifiedActor(user);
    return toEngravingWaveDto(
      await this.quotes.drawQuoteWave({ actor, requestId, zoneCode }),
    );
  }

  @Post(':requestId/assess')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.QUOTE_ASSESS)
  @ApiAssessQuoteRequestDocs()
  async assess(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: AssessQuoteRequestBodyDto,
  ): Promise<AdminQuoteRequestDto> {
    const { technicalSpec: spec } = body;
    return toReviewDto(
      await this.quotes.assessQuoteRequest({
        actor: toVerifiedActor(user),
        requestId,
        result: body.result,
        technicalSpec: spec
          ? {
              weightG: spec.weightG,
              bandWidthMm: spec.bandWidthMm,
              bandThicknessMm: spec.bandThicknessMm,
              faceWidthMm: spec.faceWidthMm ?? undefined,
              craftDays: spec.craftDays,
            }
          : undefined,
        approvedVariantId: body.approvedVariantId ?? undefined,
        reviewNote: body.reviewNote ?? undefined,
      }),
    );
  }

  @Post(':requestId/price-preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.QUOTE_APPROVE)
  @ApiPreviewQuoteDocs()
  async preview(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: QuoteDraftBodyDto,
  ): Promise<QuotePreviewDto> {
    return toQuotePreviewDto(
      await this.quotes.previewQuote({
        actor: toVerifiedActor(user),
        requestId,
        ...toDraftFields(body),
      }),
    );
  }

  @Post(':requestId/quotes')
  @RequirePermissions(PERMISSIONS.QUOTE_APPROVE)
  @ApiSendQuoteDocs()
  async send(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: QuoteDraftBodyDto,
  ): Promise<AdminQuoteRequestDto> {
    return toPricingDto(
      await this.quotes.sendQuote({
        actor: toVerifiedActor(user),
        requestId,
        ...toDraftFields(body),
      }),
    );
  }

  @Post(':requestId/return')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.QUOTE_APPROVE)
  @ApiReturnQuoteRequestDocs()
  async returnToJeweler(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() { reason }: ReturnQuoteRequestBodyDto,
  ): Promise<AdminQuoteRequestDto> {
    const actor = toVerifiedActor(user);
    return toPricingDto(
      await this.quotes.returnQuoteRequest({ actor, requestId, reason }),
    );
  }

  private seesMoney(user: AuthenticatedPrincipal): Promise<boolean> {
    return this.permissions.hasAnyPermission(user, [PERMISSIONS.QUOTE_APPROVE]);
  }
}
