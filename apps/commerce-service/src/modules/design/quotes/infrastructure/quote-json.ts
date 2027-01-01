import { isDeepStrictEqual } from 'node:util';
import type {
  CustomRingEstimate,
  EstimateWeightSource,
  TechnicalSpec,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { DesignedRing } from '../../shared/domain/ring-design';
import { toStoredConfig } from '../../../shared/ring-designs/design-config-json';
import {
  readQuotedRing,
  type StoredRing,
} from '../../../shared/ring-designs/quoted-ring';
import {
  readStoredLines,
  toStoredLines,
} from '../../../shared/ring-designs/price-lines-json';
import type {
  StoredSpec,
  StoredWorkshop,
} from '../../../shared/ring-designs/quote-figures-json';
import type { NewQuote } from '../application/quote.repository';
import type { WorkshopCost } from '../domain/quote-request';

export {
  readStoredSpec,
  readStoredWorkshop,
} from '../../../shared/ring-designs/quote-figures-json';

/**
 * The JSON columns of `design.quote_requests` and `design.quotes` with their stored snake_case keys
 * (Design document, 4.1 to 4.4). What is absent in a row that was loaded by hand is read as absent.
 */
interface StoredSnapshot extends StoredRing {
  estimate?: StoredEstimate;
}

interface StoredEstimate {
  weight_source: EstimateWeightSource;
  weight_g: number;
  lines?: unknown;
  /** Absent when a part has no price. */
  total_vnd?: number;
  missing?: { code: string; message: string; field?: string }[];
  priced_at: string;
}

/** `stored`: the config of the design. Of its AI versions only the one in use is kept. */
export function toSnapshot(
  ring: DesignedRing,
  estimate: CustomRingEstimate,
  stored: Prisma.JsonValue,
): Prisma.InputJsonObject {
  const { ai_versions, ...config } = toStoredConfig(ring, stored);
  const used = Array.isArray(ai_versions)
    ? (ai_versions as { glb_asset_id?: string }[]).filter(
        ({ glb_asset_id }) => glb_asset_id === ring.glbAssetId,
      )
    : [];
  const snapshot: StoredSnapshot = {
    name: ring.name,
    ring_variant_id: ring.ringVariantId,
    glb_asset_id: ring.glbAssetId,
    estimate: {
      weight_source: estimate.weightSource,
      weight_g: estimate.weightG,
      lines: toStoredLines(estimate.lines ?? []),
      total_vnd:
        estimate.totalVnd === undefined ? undefined : Number(estimate.totalVnd),
      missing: estimate.missing,
      priced_at: estimate.pricedAt,
    },
  };
  return compact({
    ...config,
    ...snapshot,
    ai_versions: used.length > 0 ? used : undefined,
  });
}

export function readSnapshot(value: Prisma.JsonValue): {
  ring: DesignedRing;
  estimate?: CustomRingEstimate;
} {
  const { estimate } = value as unknown as StoredSnapshot;
  return {
    ring: readQuotedRing(value),
    estimate: estimate && {
      weightSource: estimate.weight_source,
      weightG: estimate.weight_g,
      lines: readStoredLines(estimate.lines),
      totalVnd: estimate.total_vnd?.toString(),
      missing: estimate.missing ?? [],
      pricedAt: estimate.priced_at,
    },
  };
}

/** The same ring to make. Its name and its memory are nothing a Jeweler looks at. */
export function isSameRing(
  one: Prisma.JsonValue,
  other: Prisma.JsonValue,
): boolean {
  return isDeepStrictEqual(ringToMake(one), ringToMake(other));
}

function ringToMake(snapshot: Prisma.JsonValue): Prisma.InputJsonObject {
  const { ring } = readSnapshot(snapshot);
  return compact({ ...ring, name: undefined, memoryEnabled: undefined });
}

export function toStoredSpec(spec: TechnicalSpec): Prisma.InputJsonObject {
  const stored: StoredSpec = {
    weight_g: spec.weightG,
    band_width_mm: spec.bandWidthMm,
    band_thickness_mm: spec.bandThicknessMm,
    face_width_mm: spec.faceWidthMm,
    craft_days: spec.craftDays,
  };
  return compact(stored);
}

/** `quotes.price_snapshot`. A check of the table compares `total_vnd` with the price. */
export interface StoredPrice {
  lines?: unknown;
  total_vnd: number;
  /** The quote it replaces, when the system made it because the customer asked for a new price. */
  renewed_from?: string;
}

export function toPriceSnapshot({
  lines,
  priceVnd,
  renewal,
}: NewQuote): Prisma.InputJsonObject {
  return compact({
    lines: toStoredLines(lines),
    total_vnd: Number(priceVnd),
    renewed_from: renewal?.quoteId,
  } satisfies StoredPrice);
}

export function toStoredWorkshop(
  workshop: WorkshopCost,
): Prisma.InputJsonObject {
  return {
    supplier_name: workshop.supplierName,
    blank_cost_vnd: Number(workshop.blankCostVnd),
    lead_time_days: workshop.leadTimeDays,
  } satisfies StoredWorkshop;
}

/** Drops the keys without a value: Prisma refuses `undefined` inside JSON. */
function compact(value: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}
