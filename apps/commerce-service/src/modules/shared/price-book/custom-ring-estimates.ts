import { Injectable } from '@nestjs/common';
import type { CustomRingEstimate } from '@app/contracts';
import { PrismaService } from '../../../persistence/prisma/prisma.service';
import { PlatformSettings } from '../experience-grpc/platform-settings';
import { RingConfigurationReader } from '../ring-configuration';
import {
  basisOfBlank,
  priceCustomRing,
  type CustomRing,
  type EstimateBasis,
} from './custom-estimate';
import { PriceBook } from './price-book';

/** What a Custom ring costs from, before a Manager quotes it. Never a promise. */
@Injectable()
export class CustomRingEstimates {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PlatformSettings,
  ) {}

  async estimate(ring: CustomRing): Promise<CustomRingEstimate> {
    const at = new Date();
    const [basis, prices] = await Promise.all([
      this.basis(ring),
      PriceBook.load(this.prisma, {
        at,
        materialIds: ring.material ? [ring.material.id] : [],
        templateIds: ring.blank ? [ring.blank.templateId] : [],
        variantIds: ring.blank ? [ring.blank.variantId] : [],
        gemstoneIds: ring.stones.map(({ gemstoneId }) => gemstoneId),
        engravingTypes: ring.engravings.map((item) => item.engravingType),
      }),
    ]);
    const priced = priceCustomRing(ring, basis, prices);
    return {
      weightSource: basis.weightSource,
      weightG: Number(basis.weightG),
      lines: [...priced.lines],
      totalVnd: priced.totalVnd?.toString(),
      missing: [...priced.missing],
      pricedAt: at.toISOString(),
    };
  }

  private async basis({
    blank,
    material,
    ringSizeId,
  }: CustomRing): Promise<EstimateBasis> {
    if (!blank) {
      const minimum = await this.settings.get('custom_estimate');
      return {
        weightSource: 'AI_MINIMUM',
        weightG: String(minimum.ai_min_weight_g),
        labor: BigInt(minimum.ai_min_labor_vnd),
      };
    }
    const chosen = {
      materialId: material?.id ?? blank.materialId,
      ringSizeId: ringSizeId ?? blank.ringSizeId,
    };
    const candidates = await new RingConfigurationReader(
      this.prisma,
    ).activeBlanks({ templateId: blank.templateId, ...chosen });
    return basisOfBlank(blank, chosen, candidates);
  }
}
