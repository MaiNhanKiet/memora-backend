import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import type {
  GetTemplateEngravingSpecRequest,
  SearchTemplatesForAdviceRequest,
  SearchTemplatesForAdviceResponse,
  TemplateEngravingSpecResponse,
} from '@app/contracts';
import {
  INVENTORY_REPOSITORY,
  type AvailableStock,
  type InventoryRepository,
} from '../../../inventory/inventory-core/application/inventory.repository';
import {
  PRICING_REPOSITORY,
  type PricingRepository,
} from '../../../pricing/pricing-core/application/pricing.repository';
import {
  priceIdsFor,
  rankAdviceTemplates,
  toAdviceFilter,
  type AdviceFilter,
} from './advice-search';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
} from './catalog.repository';
import {
  buildEngravingSpec,
  EngravingSpecMissingError,
} from './engraving-spec';
import {
  matchTemplateRef,
  MAX_REF_LENGTH,
  type TemplateRef,
} from './template-ref';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GetTemplateEngravingSpec (D-P-15, engraving coordinate convention v1). Read-only. */
@Injectable()
export class GetTemplateEngravingSpecUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
  ) {}

  async execute(
    request: GetTemplateEngravingSpecRequest,
  ): Promise<TemplateEngravingSpecResponse> {
    const ringTemplateId = request.ringTemplateId?.trim() || undefined;
    const templateVariantId = request.templateVariantId?.trim() || undefined;
    if ((ringTemplateId === undefined) === (templateVariantId === undefined)) {
      throw new BadRequestException(
        'Exactly one of ringTemplateId or templateVariantId is required',
      );
    }
    if (!UUID_PATTERN.test(ringTemplateId ?? templateVariantId ?? '')) {
      throw new BadRequestException('Template id must be a UUID');
    }
    const row = await this.repository.findTemplateForEngraving({
      ...(ringTemplateId === undefined ? {} : { ringTemplateId }),
      ...(templateVariantId === undefined ? {} : { templateVariantId }),
    });
    if (!row) {
      throw new NotFoundException('TEMPLATE_NOT_FOUND');
    }
    try {
      return buildEngravingSpec(row);
    } catch (error: unknown) {
      if (error instanceof EngravingSpecMissingError) {
        throw new PreconditionFailedException('ENGRAVING_SPEC_MISSING');
      }
      throw error;
    }
  }
}

/** SearchTemplatesForAdvice (consultation chat, D-AI-02 phase 2). Read-only. */
@Injectable()
export class SearchTemplatesForAdviceUseCase {
  private readonly logger = new Logger(SearchTemplatesForAdviceUseCase.name);

  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(PRICING_REPOSITORY)
    private readonly pricing: PricingRepository,
    @Inject(INVENTORY_REPOSITORY)
    private readonly inventory: InventoryRepository,
  ) {}

  async execute(
    request: SearchTemplatesForAdviceRequest,
  ): Promise<SearchTemplatesForAdviceResponse> {
    const filter = toAdviceFilter(request);
    const ref = toTemplateRef(request);
    if (ref === undefined) {
      return this.rankForAdvice(filter);
    }
    const match = matchTemplateRef(
      await this.repository.findTemplateRefs(),
      ref,
    );
    if (match.ids.length > 0) {
      // The named template with all its options: the filters do not narrow it.
      const named = await this.rankForAdvice(
        {
          ...filter,
          budgetMaxVnd: undefined,
          materialFamilies: new Set(),
          materialCodes: new Set(),
          gemstoneTypes: new Set(),
          personalizationPackage: undefined,
          limit: match.ids.length,
        },
        new Set(match.ids),
      );
      if ((named.items ?? []).length > 0) {
        return { ...named, refStatus: match.status };
      }
    }
    // Not found, not sold, or no ACTIVE price: suggestions from the filters.
    const suggestions = await this.rankForAdvice(filter);
    return {
      ...suggestions,
      refStatus: match.ids.length > 0 ? 'NOT_SOLD' : match.status,
    };
  }

  private async rankForAdvice(
    filter: AdviceFilter,
    onlyIds?: ReadonlySet<string>,
  ): Promise<SearchTemplatesForAdviceResponse> {
    const all = await this.repository.findAdviceCandidates();
    const rows =
      onlyIds === undefined ? all : all.filter((r) => onlyIds.has(r.id));
    const ids = priceIdsFor(rows, filter);
    const [amounts, stock] = await Promise.all([
      this.pricing.findActiveAmounts(ids),
      this.findStock(ids),
    ]);
    return rankAdviceTemplates(rows, amounts, filter, stock);
  }

  /** Availability is optional advice: a stock read failure leaves it unknown. */
  private async findStock(ids: {
    variantIds: string[];
    gemstoneOptionIds: string[];
  }): Promise<AvailableStock | undefined> {
    try {
      return await this.inventory.findAvailableStock(ids);
    } catch (error: unknown) {
      this.logger.warn(
        `Advice stock read failed: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return undefined;
    }
  }
}

/** At most one of template_ref / template_id; an empty value counts as absent. */
function toTemplateRef(
  request: SearchTemplatesForAdviceRequest,
): TemplateRef | undefined {
  const id = (request.templateId ?? '').trim();
  const text = (request.templateRef ?? '').trim();
  if (id !== '' && text !== '') {
    throw new BadRequestException('Send templateRef or templateId, not both');
  }
  if (id !== '') {
    if (!UUID_PATTERN.test(id)) {
      throw new BadRequestException('templateId must be a UUID');
    }
    return { id };
  }
  if (text !== '') {
    if (text.length > MAX_REF_LENGTH) {
      throw new BadRequestException(
        'templateRef must be at most 120 characters',
      );
    }
    return { text };
  }
  return undefined;
}
