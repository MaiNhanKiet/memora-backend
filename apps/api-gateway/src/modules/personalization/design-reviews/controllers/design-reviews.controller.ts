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
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiDecideDesignReviewDocs,
  ApiGetDesignReviewDocs,
  ApiCheckDesignReviewArDocs,
  ApiListDesignReviewsDocs,
  ApiStartDesignReviewDocs,
} from '../docs/design-review.swagger';
import {
  DecideDesignReviewRequestDto,
  StartDesignReviewRequestDto,
  ListDesignReviewsQueryDto,
  type DecideDesignReviewResponseDto,
  type DesignReviewDetailResponseDto,
  type StartDesignReviewResponseDto,
} from '../dto/design-review.dto';
import {
  toDecideDesignReviewResponse,
  toDesignReviewDetail,
  toDesignReviewSummary,
  toStartDesignReviewResponse,
} from '../mappers/design-review-http.mapper';

@ApiTags('design-review')
@Controller('admin/design/reviews')
@RequirePermissions(PERMISSIONS.DESIGN_REVIEW)
export class DesignReviewsController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-020] GET /api/v1/admin/design/reviews
  @Get()
  @ApiListDesignReviewsDocs()
  async list(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListDesignReviewsQueryDto,
  ) {
    const result = await this.personalizationClient.listDesignReviews({
      actor: toVerifiedActor(principal),
      page: query.page,
      limit: query.limit,
      orderId: query.orderId,
    });
    return toPaginatedSuccessResponse({
      data: (result.items ?? []).map(toDesignReviewSummary),
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total ?? 0,
      },
    });
  }

  // [PERSO-021] GET /api/v1/admin/design/reviews/:reviewId
  @Get(':reviewId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetDesignReviewDocs()
  async get(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
  ): Promise<DesignReviewDetailResponseDto> {
    return toDesignReviewDetail(
      await this.personalizationClient.getDesignReview({
        actor: toVerifiedActor(principal),
        reviewId,
      }),
    );
  }

  // POST /api/v1/admin/design/reviews/:reviewId/ar-check (Manager AR check, 2026-12-11)
  @Post(':reviewId/ar-check')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiCheckDesignReviewArDocs()
  async checkAr(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
  ): Promise<DesignReviewDetailResponseDto> {
    return toDesignReviewDetail(
      await this.personalizationClient.checkDesignReviewAr({
        actor: toVerifiedActor(principal),
        reviewId,
      }),
    );
  }

  // [PERSO-022] POST /api/v1/admin/design/reviews/:reviewId/decide
  @Post(':reviewId/decide')
  @HttpCode(HttpStatus.OK)
  @ApiDecideDesignReviewDocs()
  async decide(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: DecideDesignReviewRequestDto,
  ): Promise<DecideDesignReviewResponseDto> {
    return toDecideDesignReviewResponse(
      await this.personalizationClient.decideDesignReview({
        actor: toVerifiedActor(principal),
        reviewId,
        decision: body.decision,
        notes: body.notes,
        expectedRingItemVersionId: body.expectedRingItemVersionId,
      }),
    );
  }

  // [PERSO-022A] POST /api/v1/admin/design/reviews/:reviewId/start
  @Post(':reviewId/start')
  @HttpCode(HttpStatus.OK)
  @ApiStartDesignReviewDocs()
  async start(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: StartDesignReviewRequestDto,
  ): Promise<StartDesignReviewResponseDto> {
    return toStartDesignReviewResponse(
      await this.personalizationClient.startDesignReview({
        actor: toVerifiedActor(principal),
        reviewId,
        expectedRingItemVersionId: body.expectedRingItemVersionId,
      }),
    );
  }
}
