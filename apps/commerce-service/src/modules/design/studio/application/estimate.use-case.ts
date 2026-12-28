import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  DESIGN_REASONS,
  type CustomRingEstimate,
  type CustomRingEstimateRequest,
} from '@app/contracts';
import { CustomRingEstimates } from '../../../shared/price-book/custom-ring-estimates';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { reviewCustom } from '../../shared/domain/review-custom';
import { editDesign, NEW_DESIGN } from '../../shared/domain/ring-design';
import { readDesignFields } from './design-input';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { toCustomRing } from '../../shared/application/to-custom-ring';

@Injectable()
export class EstimateUseCase {
  constructor(
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly estimates: CustomRingEstimates,
  ) {}

  async estimate({
    actor,
    stones = [],
    engravings = [],
    ...choices
  }: CustomRingEstimateRequest): Promise<CustomRingEstimate> {
    const { customerId } = requireSignedInCustomer(actor);
    const design = {
      ...editDesign(
        NEW_DESIGN,
        readDesignFields({
          ...choices,
          stones: { items: stones },
          engravings: { items: engravings },
        }),
      ),
      designType: 'CUSTOM' as const,
    };
    const catalog = await this.catalog.read(customerId, [design]);
    const { refused } = reviewCustom(design, catalog);
    if (refused.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        DESIGN_REASONS.NOT_ALLOWED,
        refused,
      );
    }
    return this.estimates.estimate(toCustomRing(design, catalog));
  }
}
