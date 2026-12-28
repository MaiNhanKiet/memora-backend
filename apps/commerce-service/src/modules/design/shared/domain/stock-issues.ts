import type { ErrorReason } from '@app/common';
import { CART_STOCK_ISSUES } from '@app/contracts';
import type { ConfiguredGemstone } from '../../../shared/ring-configuration';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';

/** What one kind of ring takes out of the stock. */
export interface StockUse {
  /** Absent: a workshop makes the blank. */
  readonly blankId?: string;
  readonly stones: readonly {
    readonly gemstoneId: string;
    readonly quantity: number;
  }[];
  readonly quantity: number;
}

interface NeededStock {
  readonly variants: ReadonlyMap<string, number>;
  readonly gemstones: ReadonlyMap<string, number>;
}

/** What all the rings need together. */
export function neededStock(rings: readonly StockUse[]): NeededStock {
  const variants = new Map<string, number>();
  const gemstones = new Map<string, number>();
  const add = (counts: Map<string, number>, id: string, quantity: number) =>
    counts.set(id, (counts.get(id) ?? 0) + quantity);
  for (const { blankId, stones, quantity } of rings) {
    if (blankId !== undefined) add(variants, blankId, quantity);
    for (const stone of stones) {
      add(gemstones, stone.gemstoneId, stone.quantity * quantity);
    }
  }
  return { variants, gemstones };
}

export function stockIssues(
  { blankId, stones }: StockUse,
  {
    stock,
    gemstones,
  }: {
    readonly stock: AvailableStock;
    readonly gemstones: ReadonlyMap<string, ConfiguredGemstone>;
  },
  needed: NeededStock,
): ErrorReason[] {
  const issues: ErrorReason[] = [];
  const check = (
    kind: keyof NeededStock,
    id: string,
    issue: { code: string; name: string; field: string },
  ) => {
    const available = stock[kind].get(id) ?? 0;
    if (available >= (needed[kind].get(id) ?? 0)) return;
    const { code, name, field } = issue;
    // A customer never sees how many are left.
    const state = available > 0 ? 'không đủ số lượng bạn chọn' : 'đã hết hàng';
    issues.push({ code, message: `${name} ${state}`, field });
  };
  if (blankId !== undefined) {
    check('variants', blankId, {
      code: CART_STOCK_ISSUES.VARIANT,
      name: 'Mẫu nhẫn này',
      field: 'ringVariantId',
    });
  }
  stones.forEach(({ gemstoneId }, index) => {
    if (stones.findIndex((s) => s.gemstoneId === gemstoneId) !== index) return;
    check('gemstones', gemstoneId, {
      code: CART_STOCK_ISSUES.GEMSTONE,
      name: gemstones.get(gemstoneId)?.name ?? 'Đá đã chọn',
      field: `stones[${index}].gemstoneId`,
    });
  });
  return issues;
}
