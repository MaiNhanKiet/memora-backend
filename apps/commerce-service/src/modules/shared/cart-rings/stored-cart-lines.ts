import type { DesignStatus, QuoteStatus } from '@app/contracts';
import type { Prisma, ring_designs } from '../../../../generated/prisma/client';
import type { DesignConfig } from '../ring-designs/design-config';
import { readStoredConfig } from '../ring-designs/design-config-json';
import { readStoredLines } from '../ring-designs/price-lines-json';
import { readQuotedRing } from '../ring-designs/quoted-ring';
import type { V3Client } from '../v3-client';
import type { CartLine, CustomLine, LineQuote, PresetLine } from './cart-line';

/** The cart of a customer or of a verified guest, which is in the database. */
export async function listCartLines(
  client: V3Client,
  customerId: string,
): Promise<CartLine[]> {
  const rows = await client.ring_designs.findMany({
    where: { status: 'IN_CART', customer_id: customerId },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  const quotes = await acceptedQuotes(
    client,
    rows.flatMap((row) => (row.design_type === 'CUSTOM' ? [row.id] : [])),
  );
  return rows.map(
    (row) =>
      toPresetLine(row) ??
      toCustomLine(
        row,
        {
          ...readStoredConfig(row.design_config),
          ringVariantId: row.ring_variant_id ?? undefined,
        },
        quotes.get(row.id),
      ),
  );
}

/** One ring as it was quoted, whatever the design looks like now. */
export async function findQuotedLine(
  client: V3Client,
  customerId: string,
  quoteId: string,
): Promise<
  | {
      readonly designStatus: DesignStatus;
      readonly line: CustomLine & { readonly quote: LineQuote };
    }
  | undefined
> {
  const row = await client.quotes.findFirst({
    where: {
      id: quoteId,
      quote_requests: { ring_designs: { customer_id: customerId } },
    },
    include: {
      quote_requests: {
        select: {
          ...REQUEST_OF_QUOTE,
          design_snapshot: true,
          ring_designs: true,
        },
      },
    },
  });
  if (!row) return undefined;
  const { ring_designs: design, design_snapshot } = row.quote_requests;
  const quote = toLineQuote(row);
  const ring = readQuotedRing(design_snapshot);
  return {
    designStatus: design.status as DesignStatus,
    line: { ...toCustomLine(design, ring, quote), quote, quantity: 1 },
  };
}

const REQUEST_OF_QUOTE = {
  ring_design_id: true,
  approved_variant_id: true,
} as const;

type QuoteRow = Prisma.quotesGetPayload<{
  include: { quote_requests: { select: typeof REQUEST_OF_QUOTE } };
}>;

/** The quote each of these designs is in the cart with, by design id. It may have expired since. */
async function acceptedQuotes(
  client: V3Client,
  designIds: string[],
): Promise<Map<string, LineQuote>> {
  if (designIds.length === 0) return new Map();
  const rows = await client.quotes.findMany({
    where: {
      quote_requests: { ring_design_id: { in: designIds } },
      status: { in: ['ACCEPTED', 'EXPIRED'] },
      responded_at: { not: null },
    },
    include: {
      quote_requests: { select: REQUEST_OF_QUOTE },
    },
    // The last one wins below.
    orderBy: { responded_at: 'asc' },
  });
  return new Map(
    rows.map((row) => [row.quote_requests.ring_design_id, toLineQuote(row)]),
  );
}

function toLineQuote(row: QuoteRow): LineQuote {
  return {
    id: row.id,
    code: row.quote_code,
    status: row.status as QuoteStatus,
    validUntil: row.valid_until,
    priceVnd: row.price_vnd,
    lines: readStoredLines((row.price_snapshot as { lines?: unknown }).lines),
    approvedVariantId: row.quote_requests.approved_variant_id ?? undefined,
    expectedCompletionDate: row.expected_completion_date
      .toISOString()
      .slice(0, 10),
  };
}

/** Undefined for a Custom ring. The table requires a blank for PRESET. */
export function toPresetLine(row: ring_designs): PresetLine | undefined {
  if (row.design_type !== 'PRESET' || row.ring_variant_id === null) {
    return undefined;
  }
  const { stones, engravings, memoryEnabled } = readStoredConfig(
    row.design_config,
  );
  return {
    id: row.id,
    name: row.name ?? undefined,
    ringVariantId: row.ring_variant_id,
    stones,
    engravings,
    memoryEnabled,
    quantity: row.quantity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toCustomLine(
  row: ring_designs,
  ring: DesignConfig & { readonly ringVariantId?: string },
  quote: LineQuote | undefined,
): CustomLine {
  const { materialId, ringSizeId, stones, engravings, memoryEnabled } = ring;
  return {
    designType: 'CUSTOM',
    id: row.id,
    name: row.name ?? undefined,
    ringVariantId: ring.ringVariantId,
    materialId,
    ringSizeId,
    stones,
    engravings,
    memoryEnabled,
    quote,
    quantity: row.quantity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
