import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  RING_SEARCH_LIMITS,
  type CatalogAdvisedRing,
  type CatalogRingChoices,
  type CatalogRingSearchRequest,
  type CatalogRingSearchResponse,
} from '@app/contracts';
import { ENGRAVING_TYPES } from '../../../shared/ring-configuration';
import { optionalUuid } from '../../shared/application/catalog-input';
import {
  adviseRing,
  byPrice,
  materialFamily,
  type AdvisedRing,
  type RingWish,
} from '../domain/ring-advice';
import {
  matchRingName,
  outcome,
  type RingNameMatch,
} from '../domain/ring-name';
import {
  RING_ADVICE_READER,
  type RingAdviceReader,
  type RingsOnSale,
} from './ring-advice.reader.port';

type Named = { readonly id: string } | { readonly name: string };

/** The rings the advice chat may suggest. */
@Injectable()
export class RingAdviceQueries {
  constructor(
    @Inject(RING_ADVICE_READER) private readonly reader: RingAdviceReader,
  ) {}

  async choices(): Promise<CatalogRingChoices> {
    const { rings, offers } = await this.reader.ringsOnSale();
    const advised = rings.flatMap((ring) => adviseRing(ring, offers) ?? []);
    return {
      materialFamilies: distinct(
        advised.flatMap(({ materials }) =>
          materials.map(({ code }) => materialFamily(code)),
        ),
      ),
      gemstoneTypes: distinct(
        advised.flatMap(({ gemstoneTypes }) => gemstoneTypes),
      ),
    };
  }

  async search(
    request: CatalogRingSearchRequest,
  ): Promise<CatalogRingSearchResponse> {
    const wish = readWish(request);
    const limit = readLimit(request.limit);
    const named = readNamed(request);
    const [match, onSale] = await Promise.all([
      named && this.findNamed(named),
      this.reader.ringsOnSale(),
    ]);
    if (match === undefined) return suggest(onSale, wish, limit);

    const found = onSale.rings
      .filter(({ templateId }) => match.ids.some((id) => id === templateId))
      .flatMap((ring) => adviseRing(ring, onSale.offers) ?? [])
      .sort(byPrice);
    if (found.length > 0) {
      return {
        data: found.map(toAdvisedRing),
        soldOutCount: 0,
        // Of several rings with the name only one may be left that can be bought.
        nameStatus: found.length === 1 ? 'MATCHED' : 'AMBIGUOUS',
      };
    }
    return {
      ...suggest(onSale, wish, limit),
      nameStatus: match.status === 'NOT_FOUND' ? 'NOT_FOUND' : 'NOT_SOLD',
    };
  }

  private async findNamed(named: Named): Promise<RingNameMatch> {
    const rings = await this.reader.ringNames();
    return 'name' in named
      ? matchRingName(rings, named.name)
      : outcome(rings.filter(({ id }) => id === named.id));
  }
}

/** Only rings that can be bought now (PLA-07). The others are counted, so the chat can say it. */
function suggest(
  { rings, offers }: RingsOnSale,
  wish: RingWish,
  limit: number,
): CatalogRingSearchResponse {
  const fitting = rings.flatMap((ring) => adviseRing(ring, offers, wish) ?? []);
  const inStock = fitting.filter((ring) => ring.inStock);
  return {
    data: inStock.sort(byPrice).slice(0, limit).map(toAdvisedRing),
    soldOutCount: fitting.length - inStock.length,
  };
}

function toAdvisedRing({
  ring,
  inStock,
  materials,
  gemstoneTypes,
  engravingTypes,
}: AdvisedRing): CatalogAdvisedRing {
  const [cheapest] = materials;
  return {
    templateId: ring.templateId,
    code: ring.code,
    name: ring.name,
    priceFromVnd: cheapest.priceFromVnd.toString(),
    priceFromVariantId: cheapest.variantId,
    inStock,
    materials: materials.map(({ code, name, family, priceFromVnd }) => ({
      code,
      name,
      family,
      priceFromVnd: priceFromVnd.toString(),
    })),
    gemstoneTypes: [...gemstoneTypes],
    engravingTypes: [...engravingTypes],
  };
}

function readNamed({
  templateId,
  ringName,
}: CatalogRingSearchRequest): Named | undefined {
  const id = optionalUuid(templateId, 'templateId');
  const name = ringName?.trim() ?? '';
  if (id !== undefined && name !== '') {
    throw new BadRequestException('Send templateId or ringName, not both');
  }
  if (name.length > RING_SEARCH_LIMITS.NAME_LENGTH) {
    throw new BadRequestException('Invalid ringName parameter');
  }
  if (id !== undefined) return { id };
  return name === '' ? undefined : { name };
}

function readWish(request: CatalogRingSearchRequest): RingWish {
  const { budgetMaxVnd, materials, gemstoneTypes, engravingType } = request;
  const engraving = ENGRAVING_TYPES.find((type) => type === engravingType);
  if (engravingType && engraving === undefined) {
    throw new BadRequestException('Invalid engravingType parameter');
  }
  if (budgetMaxVnd !== undefined && !/^[1-9]\d{0,17}$/.test(budgetMaxVnd)) {
    throw new BadRequestException('Invalid budgetMaxVnd parameter');
  }
  return {
    materials: capitals(materials),
    gemstoneTypes: capitals(gemstoneTypes),
    ...(budgetMaxVnd !== undefined && { budgetMaxVnd: BigInt(budgetMaxVnd) }),
    ...(engraving !== undefined && { engravingType: engraving }),
  };
}

function readLimit(limit: number = RING_SEARCH_LIMITS.DEFAULT_RINGS): number {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > RING_SEARCH_LIMITS.RINGS
  ) {
    throw new BadRequestException('Invalid limit parameter');
  }
  return limit;
}

function capitals(values: readonly string[] = []): ReadonlySet<string> {
  return new Set(
    values
      .map((value) => value.trim().toUpperCase())
      .filter((value) => value !== ''),
  );
}

function distinct(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}
