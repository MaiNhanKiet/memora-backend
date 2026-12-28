import type { PriceEstimateLine, PriceLineKind } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';

/** `lines` of `price_snapshot` and of the estimate in `design_snapshot` (Design document, 4.3). */
interface StoredLine {
  kind: PriceLineKind;
  label?: string;
  price_version_id?: string;
  quantity: number;
  unit?: 'GRAM';
  unit_price_vnd: number;
  subtotal_vnd: number;
  gemstone_id?: string;
  engraving_type?: string;
  position_codes?: string[];
}

export function toStoredLines(
  lines: readonly PriceEstimateLine[],
): Prisma.InputJsonArray {
  const stored = lines.map((line): StoredLine => ({
    kind: line.kind,
    label: line.label,
    price_version_id: line.priceVersionId,
    quantity: line.quantity,
    unit: line.unit,
    // At most MAX_PRICE_VND times a few hundred stones: far below 2^53.
    unit_price_vnd: Number(line.unitPriceVnd),
    subtotal_vnd: Number(line.subtotalVnd),
    gemstone_id: line.gemstoneId,
    engraving_type: line.engravingType,
    position_codes: line.positionCodes,
  }));
  // Drops the keys without a value: Prisma refuses `undefined` inside JSON.
  return JSON.parse(JSON.stringify(stored)) as Prisma.InputJsonArray;
}

/** A row that was loaded by hand may have no lines. */
export function readStoredLines(value: unknown): PriceEstimateLine[] {
  const lines = (value ?? []) as readonly StoredLine[];
  return lines.map((line) => ({
    kind: line.kind,
    label: line.label ?? '',
    priceVersionId: line.price_version_id,
    quantity: line.quantity,
    unit: line.unit,
    unitPriceVnd: String(line.unit_price_vnd),
    subtotalVnd: String(line.subtotal_vnd),
    gemstoneId: line.gemstone_id,
    engravingType: line.engraving_type,
    positionCodes: line.position_codes,
  }));
}
