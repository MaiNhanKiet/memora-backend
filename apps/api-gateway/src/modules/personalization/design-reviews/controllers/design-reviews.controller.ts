import {
  BadRequestException,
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
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { AR_FRAME_MAX_BYTES, PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiDecideDesignReviewDocs,
  ApiGetDesignReviewDocs,
  ApiCheckDesignReviewArDocs,
  ApiListDesignReviewsDocs,
  ApiScanDesignReviewArDocs,
  ApiStartDesignReviewDocs,
} from '../docs/design-review.swagger';
import {
  DecideDesignReviewRequestDto,
  StartDesignReviewRequestDto,
  ListDesignReviewsQueryDto,
  type DecideDesignReviewResponseDto,
  type DesignReviewArScanResponseDto,
  type DesignReviewDetailResponseDto,
  type StartDesignReviewResponseDto,
} from '../dto/design-review.dto';
import {
  toDecideDesignReviewResponse,
  toDesignReviewDetail,
  toDesignReviewSummary,
  toStartDesignReviewResponse,
} from '../mappers/design-review-http.mapper';

const AR_FRAME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
]);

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

  // POST /api/v1/admin/design/reviews/:reviewId/ar-scan (staff AR scan test, 2026-12-11)
  @Post(':reviewId/ar-scan')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('frame', {
      limits: { fileSize: AR_FRAME_MAX_BYTES, files: 1 },
    }),
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiScanDesignReviewArDocs()
  async scanAr(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @UploadedFile() frame?: { buffer: Buffer; mimetype: string },
  ): Promise<DesignReviewArScanResponseDto> {
    if (!frame || !AR_FRAME_TYPES.has(frame.mimetype)) {
      throw new BadRequestException('AR_FRAME_INVALID');
    }
    const result = await this.personalizationClient.scanDesignReviewAr({
      actor: toVerifiedActor(principal),
      reviewId,
      frame: frame.buffer,
    });
    return { ...result, quad: result.quad ?? [] };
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
