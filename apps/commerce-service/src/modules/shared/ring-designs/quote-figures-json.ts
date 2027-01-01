import type { TechnicalSpec } from '@app/contracts';
import type { Prisma } from '../../../../generated/prisma/client';

/** `quote_requests.technical_spec` with its stored keys (Design document, 4.3). */
export interface StoredSpec {
  weight_g?: number;
  band_width_mm: number;
  band_thickness_mm: number;
  face_width_mm?: number;
  craft_days?: number;
}

/** `quotes.workshop_quote` with its stored keys (Design document, 4.4). */
export interface StoredWorkshop {
  supplier_name?: string;
  blank_cost_vnd: number;
  lead_time_days: number;
}

/** What a workshop asks for a blank that is not in the stock. */
export interface WorkshopCost {
  readonly supplierName: string;
  readonly blankCostVnd: bigint;
  readonly leadTimeDays: number;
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
