import type {
  CustomRingEstimate,
  EstimateWeightSource,
  TechnicalSpec,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { DesignedRing } from '../../shared/domain/ring-design';
import {
  readStoredConfig,
  toStoredConfig,
} from '../../../shared/ring-designs/design-config-json';
import {
  readStoredLines,
  toStoredLines,
} from '../../../shared/ring-designs/price-lines-json';
import type { QuoteTerms, WorkshopCost } from '../domain/quote-request';

/**
 * The JSON columns of `design.quote_requests` and `design.quotes` with their stored snake_case keys
 * (Design document, 4.1 to 4.4). What is absent in a row that was loaded by hand is read as absent.
 */
interface StoredSnapshot {
  name?: string;
  ring_variant_id?: string;
  glb_asset_id?: string;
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

interface StoredSpec {
  weight_g?: number;
  band_width_mm: number;
  band_thickness_mm: number;
  face_width_mm?: number;
  craft_days?: number;
}

interface StoredWorkshop {
  supplier_name?: string;
  blank_cost_vnd: number;
  lead_time_days: number;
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
  const { name, ring_variant_id, glb_asset_id, estimate } =
    value as unknown as StoredSnapshot;
  return {
    ring: {
      ...readStoredConfig(value),
      name,
      ringVariantId: ring_variant_id,
      glbAssetId: glb_asset_id,
    },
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

export function readStoredSpec(
  value: Prisma.JsonValue,
): TechnicalSpec | undefined {
  const stored = value as StoredSpec | null;
  if (stored?.weight_g === undefined) return undefined;
  return {
    weightG: stored.weight_g,
    bandWidthMm: stored.band_width_mm,
    bandThicknessMm: stored.band_thickness_mm,
    faceWidthMm: stored.face_width_mm,
    craftDays: stored.craft_days,
  };
}

export function toPriceSnapshot({
  lines,
  priceVnd,
}: QuoteTerms): Prisma.InputJsonObject {
  return { lines: toStoredLines(lines), total_vnd: Number(priceVnd) };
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

export function readStoredWorkshop(
  value: Prisma.JsonValue,
): WorkshopCost | undefined {
  const stored = value as StoredWorkshop | null;
  if (stored?.supplier_name === undefined) return undefined;
  return {
    supplierName: stored.supplier_name,
    blankCostVnd: BigInt(stored.blank_cost_vnd),
    leadTimeDays: stored.lead_time_days,
  };
}

/** Drops the keys without a value: Prisma refuses `undefined` inside JSON. */
function compact(value: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}
