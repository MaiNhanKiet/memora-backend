import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  QUOTE_REASONS,
  type PaginatedGrpcResult,
  type QuoteAssessRequest,
  type QuoteRequestActionRequest,
  type QuoteReview,
  type QuoteStaffListRequest,
} from '@app/contracts';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import type { QuoteRequest } from '../domain/quote-request';
import { requireChanged } from './quote-errors';
import { readAssessment } from './quote-input';
import { QuoteNotices } from './quote-notices';
import { listPage, requireRequest } from './quote-lookup';
import { QUOTE_REPOSITORY, type QuoteRepository } from './quote.repository';
import { QuoteViews } from './quote-views';

/** The work of a Jeweler. The Gateway has checked `quote.assess`. */
@Injectable()
export class QuoteReviewUseCases {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly views: QuoteViews,
    private readonly notices: QuoteNotices,
  ) {}

  list(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuoteReview>> {
    requireUserActor(parseVerifiedActor(request.actor));
    return listPage(this.quotes, request, (requests) =>
      this.views.forJeweler(requests, { withModels: false }),
    );
  }

  async get({
    actor,
    requestId,
  }: QuoteRequestActionRequest): Promise<QuoteReview> {
    requireUserActor(parseVerifiedActor(actor));
    return this.show(await requireRequest(this.quotes, requestId));
  }

  async assess(request: QuoteAssessRequest): Promise<QuoteReview> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const assessment = readAssessment(request);
    const { approvedVariantId } = assessment;
    const current = await requireRequest(this.quotes, request.requestId);
    if (approvedVariantId !== undefined) {
      await this.requireUsableBlank(approvedVariantId, current);
    }
    const assessed = requireChanged(
      await this.quotes.assess(current.id, {
        ...assessment,
        jewelerId: userId,
      }),
    );
    this.notices.assessed(assessed);
    return this.show(assessed);
  }

  /** The size is up to the Jeweler, who can resize a blank; the metal is what the price is for. */
  private async requireUsableBlank(
    variantId: string,
    { ring }: QuoteRequest,
  ): Promise<void> {
    const { variants } = await this.catalog.read('', [
      { ...ring, engravings: [] },
      { ringVariantId: variantId, stones: [], engravings: [] },
    ]);
    const blank = variants.get(variantId);
    const { materialId = variants.get(ring.ringVariantId ?? '')?.materialId } =
      ring;
    const refuse = (code: string, message: string) => {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        QUOTE_REASONS.BLANK_NOT_USABLE,
        [{ code, message, field: 'approvedVariantId' }],
      );
    };
    if (!blank)
      return refuse('RING_VARIANT_UNKNOWN', 'Không tìm thấy phôi này');
    if (!blank.isActive || !blank.isTemplateActive) {
      return refuse('VARIANT_NOT_AVAILABLE', 'Phôi này hiện không còn dùng');
    }
    if (blank.materialId !== materialId) {
      return refuse(
        'BLANK_MATERIAL_DIFFERENT',
        'Phôi này khác vật liệu khách đã chọn',
      );
    }
  }

  private async show(request: QuoteRequest): Promise<QuoteReview> {
    const [review] = await this.views.forJeweler([request], {
      withModels: true,
    });
    return review;
  }
}
