import {
  HttpStatus,
  Inject,
  Injectable,
  PreconditionFailedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  DESIGN_REASONS,
  QUOTE_REASONS,
  type DesignRequest,
  type QuoteAnswerRequest,
  type QuoteCreateRequest,
  type QuoteRequestActionRequest,
  type QuoteVersion,
  type QuoteVersionListResponse,
} from '@app/contracts';
import { SoundWaves } from '../../../shared/engraving-sources/sound-waves';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { CustomRingEstimates } from '../../../shared/price-book/custom-ring-estimates';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { toCustomRing } from '../../shared/application/to-custom-ring';
import { reviewDesign } from '../../shared/domain/review-design';
import type { RingDesign } from '../../shared/domain/ring-design';
import { refusal, requireChanged } from './quote-errors';
import { readCustomerNote, readRejection } from './quote-input';
import { QuoteNotices } from './quote-notices';
import {
  QUOTE_REPOSITORY,
  type QuoteChange,
  type QuoteRepository,
} from './quote.repository';
import { QuoteViews } from './quote-views';

@Injectable()
export class CustomerQuotesUseCases {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly estimates: CustomRingEstimates,
    private readonly settings: PlatformSettings,
    private readonly waves: SoundWaves,
    private readonly views: QuoteViews,
    private readonly notices: QuoteNotices,
  ) {}

  async request(request: QuoteCreateRequest): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const customerNote = readCustomerNote(request.customerNote);
    const design = await this.requireDesign(customerId, request.designId);
    if (design.status === 'ORDERED') throw refusal(DESIGN_REASONS.ORDERED);
    if (design.designType !== 'CUSTOM') {
      throw new PreconditionFailedException(QUOTE_REASONS.CUSTOM_ONLY);
    }
    const catalog = await this.catalog.read(customerId, [design]);
    const issues = reviewDesign(design, catalog).all;
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        QUOTE_REASONS.DESIGN_INCOMPLETE,
        issues,
      );
    }
    await this.requireWaves(customerId, design);
    const [estimate, dailyLimit] = await Promise.all([
      this.estimates.estimate(toCustomRing(design, catalog)),
      this.settings.get('quote_request_daily_limit'),
    ]);
    const created = requireChanged(
      await this.quotes.create({
        customerId,
        design,
        estimate,
        customerNote,
        dailyLimit,
      }),
    );
    this.notices.reviewNeeded(created);
    return this.show(customerId, created);
  }

  /** Only a drawing shows that there is something to hear in the chosen seconds. */
  private async requireWaves(
    customerId: string,
    design: RingDesign,
  ): Promise<void> {
    await Promise.all(
      design.engravings.map(async (engraving) => {
        if (
          engraving.engravingType === 'SOUNDWAVE' &&
          engraving.engravingSourceId !== undefined
        ) {
          await this.waves.draw({
            customerId,
            sourceId: engraving.engravingSourceId,
            style: engraving.style,
            segmentStartMs: engraving.segmentStartMs,
          });
        }
      }),
    );
  }

  async list({
    actor,
    designId,
  }: DesignRequest): Promise<QuoteVersionListResponse> {
    const { customerId } = requireSignedInCustomer(actor);
    const design = await this.requireDesign(customerId, designId);
    const requests = await this.quotes.listOfDesign(design.id);
    return { data: await this.views.forCustomer(customerId, requests) };
  }

  async cancel({
    actor,
    requestId,
  }: QuoteRequestActionRequest): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(actor);
    if (!isUUID(requestId)) throw refusal(QUOTE_REASONS.REQUEST_NOT_FOUND);
    return this.show(
      customerId,
      await this.quotes.cancel(customerId, requestId),
    );
  }

  /** To go on from an earlier version. What was changed since is lost; every version that was sent stays. */
  async restore({
    actor,
    requestId,
  }: QuoteRequestActionRequest): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(actor);
    if (!isUUID(requestId)) throw refusal(QUOTE_REASONS.REQUEST_NOT_FOUND);
    return this.show(
      customerId,
      await this.quotes.restore(customerId, requestId),
    );
  }

  async accept({ actor, quoteId }: QuoteAnswerRequest): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(actor);
    if (!isUUID(quoteId)) throw refusal(QUOTE_REASONS.NOT_FOUND);
    return this.show(customerId, await this.quotes.accept(customerId, quoteId));
  }

  async reject(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const reason = readRejection(request.reason);
    if (!isUUID(request.quoteId)) throw refusal(QUOTE_REASONS.NOT_FOUND);
    return this.show(
      customerId,
      await this.quotes.reject(customerId, request.quoteId, reason),
    );
  }

  private async requireDesign(
    customerId: string,
    designId: string,
  ): Promise<RingDesign> {
    const design = isUUID(designId)
      ? await this.quotes.findDesign(customerId, designId)
      : undefined;
    if (!design) throw refusal(DESIGN_REASONS.NOT_FOUND);
    return design;
  }

  private async show(
    customerId: string,
    change: QuoteChange,
  ): Promise<QuoteVersion> {
    const [version] = await this.views.forCustomer(customerId, [
      requireChanged(change),
    ]);
    return version;
  }
}
