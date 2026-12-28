import type { ErrorReason } from '@app/common';
import { CART_STOCK_ISSUES, type PriceEstimateLine } from '@app/contracts';
import type { PriceBook } from '../../../shared/price-book/price-book';
import { priceRing } from '../../../shared/price-book/price-ring';
import {
  checkConfiguration,
  type ConfiguredGemstone,
  type ConfiguredVariant,
} from '../../../shared/ring-configuration';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';
import type { CartLine } from './cart-line';

/** The catalog, prices and stock a cart is checked against, read at one moment. */
export interface CartMarket {
  readonly at: Date;
  readonly variants: ReadonlyMap<string, ConfiguredVariant>;
  readonly gemstones: ReadonlyMap<string, ConfiguredGemstone>;
  readonly prices: PriceBook;
  readonly stock: AvailableStock;
}

export interface CheckedLine {
  readonly line: CartLine;
  /** Of one ring, when it can be made and every part has a price. */
  readonly price?: {
    readonly unitVnd: bigint;
    readonly lines: readonly PriceEstimateLine[];
  };
  /** Why the line cannot be ordered now. Empty when it can. */
  readonly issues: readonly ErrorReason[];
}

/** Stock is compared with what all the lines need together, because they are ordered together. */
export function checkLines(
  lines: readonly CartLine[],
  market: CartMarket,
): CheckedLine[] {
  const needed = neededStock(lines);
  return lines.map((line) => {
    const variant = market.variants.get(line.ringVariantId) ?? null;
    const { gemstones, prices } = market;
    const issues = checkConfiguration(line, { variant, gemstones });
    if (issues.length > 0 || variant === null) return { line, issues };

    const priced = priceRing(line, variant, gemstones, prices);
    return {
      line,
      ...(priced.missing.length === 0 && {
        price: { unitVnd: priced.totalVnd, lines: priced.lines },
      }),
      issues: [...priced.missing, ...stockIssues(line, market, needed)],
    };
  });
}

interface NeededStock {
  readonly variants: ReadonlyMap<string, number>;
  readonly gemstones: ReadonlyMap<string, number>;
}

function neededStock(lines: readonly CartLine[]): NeededStock {
  const variants = new Map<string, number>();
  const gemstones = new Map<string, number>();
  const add = (counts: Map<string, number>, id: string, quantity: number) =>
    counts.set(id, (counts.get(id) ?? 0) + quantity);
  for (const line of lines) {
    add(variants, line.ringVariantId, line.quantity);
    for (const { gemstoneId, quantity } of line.stones) {
      add(gemstones, gemstoneId, quantity * line.quantity);
    }
  }
  return { variants, gemstones };
}

function stockIssues(
  line: CartLine,
  { stock, gemstones }: CartMarket,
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
  check('variants', line.ringVariantId, {
    code: CART_STOCK_ISSUES.VARIANT,
    name: 'Mẫu nhẫn này',
    field: 'ringVariantId',
  });
  line.stones.forEach(({ gemstoneId }, index) => {
    if (line.stones.findIndex((s) => s.gemstoneId === gemstoneId) !== index) {
      return;
    }
    check('gemstones', gemstoneId, {
      code: CART_STOCK_ISSUES.GEMSTONE,
      name: gemstones.get(gemstoneId)?.name ?? 'Đá đã chọn',
      field: `stones[${index}].gemstoneId`,
    });
  });
  return issues;
}
