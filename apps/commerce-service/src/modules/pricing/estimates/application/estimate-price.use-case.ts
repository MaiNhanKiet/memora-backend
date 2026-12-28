import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  PRICE_REASONS,
  PRICED_ENGRAVING_TYPES,
  type PriceEstimate,
  type PriceEstimateRequest,
} from '@app/contracts';
import { priceRing } from '../../../shared/price-book/price-ring';
import {
  checkConfiguration,
  type RingSelection,
} from '../../../shared/ring-configuration';
import {
  RING_PRICE_SOURCE,
  type RingPriceSource,
} from './ring-price-source.port';

@Injectable()
export class EstimatePriceUseCase {
  constructor(
    @Inject(RING_PRICE_SOURCE)
    private readonly source: RingPriceSource,
  ) {}

  async execute(request: PriceEstimateRequest): Promise<PriceEstimate> {
    const selection = toSelection(request);
    const gemstoneIds = selection.stones.map(({ gemstoneId }) => gemstoneId);
    const configuration = await this.source.configuration(
      selection.ringVariantId,
      gemstoneIds,
    );
    const issues = checkConfiguration(selection, configuration);
    const { variant, gemstones } = configuration;
    if (issues.length > 0 || variant === null) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        PRICE_REASONS.CONFIGURATION_INVALID,
        issues,
      );
    }

    const at = new Date();
    const prices = await this.source.prices({
      at,
      materialIds: [variant.materialId],
      templateIds: [variant.templateId],
      variantIds: [variant.variantId],
      gemstoneIds,
      engravingTypes: selection.engravings?.map(
        ({ engravingType }) => engravingType,
      ),
    });
    const { lines, totalVnd, missing } = priceRing(
      selection,
      variant,
      gemstones,
      prices,
    );
    if (missing.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        PRICE_REASONS.NOT_CONFIGURED,
        missing,
      );
    }
    return {
      ringVariantId: variant.variantId,
      pricedAt: at.toISOString(),
      lines,
      totalVnd: totalVnd.toString(),
    };
  }
}

/** Empty lists are not sent over gRPC. */
function toSelection(request: PriceEstimateRequest): RingSelection {
  const { ringVariantId, stones = [], engravings = [] } = request;
  const isValid =
    isUUID(ringVariantId) &&
    stones.every(
      ({ gemstoneId, quantity }) =>
        isUUID(gemstoneId) && Number.isInteger(quantity) && quantity > 0,
    ) &&
    engravings.every(({ engravingType }) =>
      PRICED_ENGRAVING_TYPES.some((type) => type === engravingType),
    );
  if (!isValid) throw new BadRequestException('Invalid ring selection');
  return { ringVariantId, stones, engravings };
}
