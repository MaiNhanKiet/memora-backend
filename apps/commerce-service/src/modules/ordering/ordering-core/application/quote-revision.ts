import { createHash } from 'node:crypto';
import { stableJson } from '../../../shared/idempotency/request-id';
import type { OrderingQuoteRecord } from './ordering.repository';

/**
 * Content fingerprint of a quote. The quotes table has no revision column, so the
 * revision is derived from what a staff member can change: amounts, validity and
 * the price lines. Line ids are ignored because an update regenerates them.
 */
export function computeQuoteRevision(quote: OrderingQuoteRecord): string {
  const lines = quote.items
    .map((item) => [
      item.ringItemId ?? '',
      item.componentType,
      item.description ?? '',
      item.quantity,
      item.unitAmount,
      item.lineAmount,
    ])
    .sort((a, b) => (stableJson(a) < stableJson(b) ? -1 : 1));
  return createHash('sha256')
    .update(
      stableJson({
        id: quote.id,
        status: quote.status,
        delivery: quote.deliveryAmount,
        adjustment: quote.adjustmentAmount,
        total: quote.totalAmount,
        validUntil: quote.validUntil?.toISOString() ?? null,
        lines,
      }),
    )
    .digest('hex')
    .slice(0, 16);
}
