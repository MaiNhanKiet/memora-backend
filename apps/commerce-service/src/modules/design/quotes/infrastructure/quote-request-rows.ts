import type { DesignStatus, QuotePerson, QuoteStatus } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { V3Client } from '../../../shared/v3-client';
import { readStoredLines } from '../../../shared/ring-designs/price-lines-json';
import type {
  QuoteRequest,
  QuoteRequestStatus,
  SentQuote,
} from '../domain/quote-request';
import {
  readSnapshot,
  readStoredSpec,
  readStoredWorkshop,
  type StoredPrice,
} from './quote-json';

const PERSON = { select: { id: true, full_name: true } } as const;
const REQUEST_PARTS = {
  users: PERSON,
  ring_designs: { select: { status: true, quantity: true, users: PERSON } },
} satisfies Prisma.quote_requestsInclude;
const QUOTE_PARTS = { users: PERSON } satisfies Prisma.quotesInclude;

type RequestRow = Prisma.quote_requestsGetPayload<{
  include: typeof REQUEST_PARTS;
}>;
type QuoteRow = Prisma.quotesGetPayload<{ include: typeof QUOTE_PARTS }>;

/**
 * Newest first, each with its quotes and its place among the requests of its design.
 *
 * The quotes are read by themselves: a partial unique index makes Prisma believe that a request has
 * at most one quote, so `include: { quotes: true }` would leave out the others.
 */
export async function loadRequests(
  client: V3Client,
  where: Prisma.quote_requestsWhereInput,
): Promise<QuoteRequest[]> {
  const rows = await client.quote_requests.findMany({
    where,
    include: REQUEST_PARTS,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  if (rows.length === 0) return [];
  const designIds = [...new Set(rows.map((row) => row.ring_design_id))];
  const [quotes, versions] = await Promise.all([
    client.quotes.findMany({
      where: { quote_request_id: { in: rows.map(({ id }) => id) } },
      include: QUOTE_PARTS,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    }),
    client.quote_requests.findMany({
      where: { ring_design_id: { in: designIds } },
      select: { id: true, ring_design_id: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return rows.map((row) => ({
    ...toRequest(row),
    versionNo:
      versions
        .filter((version) => version.ring_design_id === row.ring_design_id)
        .findIndex(({ id }) => id === row.id) + 1,
    quotes: quotes
      .filter((quote) => quote.quote_request_id === row.id)
      .map(toSentQuote),
  }));
}

function toRequest(
  row: RequestRow,
): Omit<QuoteRequest, 'versionNo' | 'quotes'> {
  return {
    ...readSnapshot(row.design_snapshot),
    id: row.id,
    designId: row.ring_design_id,
    customer: toPerson(row.ring_designs.users),
    designStatus: row.ring_designs.status as DesignStatus,
    quantity: row.ring_designs.quantity,
    customerNote: row.customer_note ?? undefined,
    status: row.status as QuoteRequestStatus,
    technicalSpec: readStoredSpec(row.technical_spec),
    approvedVariantId: row.approved_variant_id ?? undefined,
    note: row.review_note ?? undefined,
    reviewedBy: row.users ? toPerson(row.users) : undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    createdAt: row.created_at,
  };
}

function toSentQuote(row: QuoteRow): SentQuote {
  const { lines, renewed_from } = row.price_snapshot as unknown as StoredPrice;
  return {
    id: row.id,
    code: row.quote_code,
    status: row.status as QuoteStatus,
    priceVnd: row.price_vnd,
    lines: readStoredLines(lines),
    managerNote: row.manager_note ?? undefined,
    workshop: readStoredWorkshop(row.workshop_quote),
    expectedCompletionDate: row.expected_completion_date
      .toISOString()
      .slice(0, 10),
    validUntil: row.valid_until,
    reason: row.reason ?? undefined,
    createdBy: toPerson(row.users),
    isAutomatic: renewed_from !== undefined,
    createdAt: row.created_at,
    respondedAt: row.responded_at ?? undefined,
  };
}

function toPerson(user: { id: string; full_name: string | null }): QuotePerson {
  return { userId: user.id, fullName: user.full_name ?? '' };
}
