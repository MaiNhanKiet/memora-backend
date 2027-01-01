import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  CART_LIMITS,
  CART_REASONS,
  DESIGN_REASONS,
  QUOTE_REASONS,
  type QuoteStage,
} from '@app/contracts';
import {
  Prisma,
  type ring_designs,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { RingDesign } from '../../shared/domain/ring-design';
import { toRingDesign } from '../../shared/infrastructure/design-row';
import { lockDesign } from '../../../shared/ring-designs/lock-design';
import {
  becomeQuotedRing,
  expireQuotes,
  releaseAcceptedQuote,
} from '../../../shared/ring-designs/quote-rows';
import type {
  Assessment,
  NewQuote,
  NewQuoteRequest,
  QuoteChange,
  QuoteRepository,
} from '../application/quote.repository';
import {
  waitsForRenewal,
  whyNotQuotable,
  type QuoteRequest,
  type SentQuote,
} from '../domain/quote-request';
import { whyNotRenewable } from '../domain/quote-renewal';
import { vietnamDayStart } from '../../../shared/vietnam-day';
import {
  isSameRing,
  toPriceSnapshot,
  toSnapshot,
  toStoredSpec,
  toStoredWorkshop,
} from './quote-json';
import { loadRequests } from './quote-request-rows';

/** Customers read these codes aloud: no letter or digit looks like another one. */
const CODE_CHARACTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;
const CODE_ATTEMPTS = 5;
const OTHER_VERSION_CHOSEN = 'Khách chọn phiên bản khác';
/** On an expired quote it means that the request waits for a new one. */
const RENEWAL_ASKED = 'Khách xin báo giá lại';

/** What a change works with: the design is locked, and `request` was read after that. */
interface LockedRequest {
  readonly tx: Prisma.TransactionClient;
  readonly now: Date;
  readonly design: ring_designs;
  readonly request: QuoteRequest;
}
/** The code of a refusal, or nothing. */
type Outcome = string | undefined;

@Injectable()
export class PrismaQuoteRepository implements QuoteRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findDesign(
    customerId: string,
    designId: string,
  ): Promise<RingDesign | undefined> {
    const row = await this.prisma.ring_designs.findFirst({
      where: { id: designId, customer_id: customerId },
    });
    return row ? toRingDesign(row) : undefined;
  }

  listOfDesign(designId: string): Promise<QuoteRequest[]> {
    return loadRequests(this.prisma, { ring_design_id: designId });
  }

  async list({
    stage,
    skip,
    take,
  }: {
    stage?: QuoteStage;
    skip: number;
    take: number;
  }): Promise<{ items: QuoteRequest[]; total: number }> {
    // The same stages as `stageOf`.
    const staged = Prisma.sql`
      SELECT r.id, r.created_at,
        CASE
          WHEN NOT (
            SELECT q.status = 'EXPIRED' AND q.reason IS NOT NULL
            FROM design.quotes q WHERE q.quote_request_id = r.id
            ORDER BY q.created_at DESC, q.id DESC LIMIT 1) THEN 'QUOTED'
          WHEN r.status = 'PENDING' THEN 'WAITING_REVIEW'
          WHEN r.status = 'APPROVED' THEN 'WAITING_PRICE'
          ELSE r.status
        END AS stage
      FROM design.quote_requests r`;
    const filter = stage ? Prisma.sql`WHERE stage = ${stage}` : Prisma.empty;
    const [page, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM (${staged}) AS staged ${filter}
        ORDER BY (stage NOT IN ('WAITING_REVIEW', 'WAITING_PRICE')), created_at, id
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total FROM (${staged}) AS staged ${filter}`,
    ]);
    const ids = page.map(({ id }) => id);
    const requests = await loadRequests(this.prisma, { id: { in: ids } });
    const byId = new Map(requests.map((request) => [request.id, request]));
    return { items: ids.flatMap((id) => byId.get(id) ?? []), total };
  }

  async find(requestId: string): Promise<QuoteRequest | undefined> {
    const [request] = await loadRequests(this.prisma, { id: requestId });
    return request;
  }

  async findQuoted(
    customerId: string,
    quoteId: string,
  ): Promise<QuoteRequest | undefined> {
    const requestId = await this.requestIdOf(customerId, quoteId);
    return requestId === undefined ? undefined : this.find(requestId);
  }

  create({
    customerId,
    design,
    estimate,
    customerNote,
    dailyLimit,
  }: NewQuoteRequest): Promise<QuoteChange> {
    return this.prisma.$transaction(async (tx) => {
      const stored = await lockDesign(tx, customerId, design.id);
      if (!stored) return DESIGN_REASONS.NOT_FOUND;
      if (stored.status === 'ORDERED') return DESIGN_REASONS.ORDERED;
      if (stored.updated_at.getTime() !== design.updatedAt.getTime()) {
        return DESIGN_REASONS.CHANGED;
      }
      if (await hasPendingRequest(tx, design.id)) {
        return QUOTE_REASONS.REQUEST_PENDING;
      }
      const snapshot = toSnapshot(design, estimate, stored.design_config);
      if (await wasSentBack(tx, design.id, snapshot)) {
        return QUOTE_REASONS.DESIGN_UNCHANGED;
      }
      // Requests for two designs at once must not both be the last one of the day.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('quote-requests:' || ${customerId}, 0))`;
      const now = new Date();
      const sentToday = await tx.quote_requests.count({
        where: {
          ring_designs: { customer_id: customerId },
          created_at: { gte: vietnamDayStart(now) },
        },
      });
      if (sentToday >= dailyLimit) return QUOTE_REASONS.LIMIT_REACHED;
      const { id } = await tx.quote_requests.create({
        data: {
          ring_design_id: design.id,
          design_snapshot: snapshot,
          customer_note: customerNote,
          created_at: now,
        },
        select: { id: true },
      });
      return requestOf(tx, id);
    });
  }

  cancel(customerId: string, requestId: string): Promise<QuoteChange> {
    return this.change(requestId, customerId, async ({ tx, request }) => {
      const { status, quotes } = request;
      if (status === 'CANCELLED') return undefined;
      const isWaiting = status === 'PENDING' || status === 'APPROVED';
      if (!isWaiting || quotes.length > 0) return QUOTE_REASONS.NOT_CANCELLABLE;
      await tx.quote_requests.update({
        where: { id: requestId },
        data: { status: 'CANCELLED' },
      });
      return undefined;
    });
  }

  restore(customerId: string, requestId: string): Promise<QuoteChange> {
    return this.change(requestId, customerId, async (locked) => {
      const { tx, now, design } = locked;
      if (design.status === 'ORDERED') return DESIGN_REASONS.ORDERED;
      if (design.status === 'IN_CART') {
        await releaseAcceptedQuote(tx, design.id, now);
      }
      await becomeVersion(locked, 'DRAFT');
      return undefined;
    });
  }

  accept(customerId: string, quoteId: string): Promise<QuoteChange> {
    return this.answer(customerId, quoteId, async (locked, quote) => {
      const { tx, now, design } = locked;
      if (design.status === 'ORDERED') return DESIGN_REASONS.ORDERED;
      if (quote.status === 'ACCEPTED') return undefined;
      if (quote.status === 'EXPIRED') return QUOTE_REASONS.EXPIRED;
      if (quote.status !== 'SENT') return QUOTE_REASONS.NOT_OPEN;
      if (design.status !== 'IN_CART') {
        const lines = await tx.ring_designs.count({
          where: { customer_id: customerId, status: 'IN_CART' },
        });
        if (lines >= CART_LIMITS.ITEMS) return CART_REASONS.LIMIT_REACHED;
      }
      // First the others: only one quote of a request may be open.
      await tx.quotes.updateMany({
        where: {
          quote_requests: { ring_design_id: design.id },
          status: { in: ['SENT', 'ACCEPTED'] },
          id: { not: quoteId },
        },
        data: { status: 'CANCELLED', reason: OTHER_VERSION_CHOSEN },
      });
      await tx.quotes.update({
        where: { id: quoteId },
        data: { status: 'ACCEPTED', responded_at: now },
      });
      await becomeVersion(locked, 'IN_CART');
      return undefined;
    });
  }

  reject(
    customerId: string,
    quoteId: string,
    reason: string | undefined,
  ): Promise<QuoteChange> {
    return this.answer(customerId, quoteId, async ({ tx, now }, quote) => {
      if (quote.status === 'EXPIRED') return QUOTE_REASONS.EXPIRED;
      if (quote.status !== 'SENT') return QUOTE_REASONS.NOT_OPEN;
      await tx.quotes.update({
        where: { id: quoteId },
        data: { status: 'REJECTED', responded_at: now, reason },
      });
      return undefined;
    });
  }

  askRenewal(customerId: string, quoteId: string): Promise<QuoteChange> {
    return this.answer(customerId, quoteId, async ({ tx, now, request }) => {
      const refusal = whyNotRenewable(request, quoteId, now);
      if (refusal) return refusal;
      if (waitsForRenewal(request)) return undefined;
      await tx.quotes.update({
        where: { id: quoteId },
        data: { reason: RENEWAL_ASKED },
      });
      await recordAudit(tx, {
        actorUserId: customerId,
        action: 'QUOTE_RENEWAL_ASKED',
        entityType: 'quotes',
        entityId: quoteId,
      });
      return undefined;
    });
  }

  assess(
    requestId: string,
    { jewelerId, result, technicalSpec, approvedVariantId, note }: Assessment,
  ): Promise<QuoteChange> {
    return this.change(requestId, undefined, async ({ tx, now, request }) => {
      if (request.status !== 'PENDING') return QUOTE_REASONS.NOT_PENDING;
      const spec = technicalSpec ? toStoredSpec(technicalSpec) : null;
      await tx.quote_requests.update({
        where: { id: requestId },
        data: {
          status: result,
          technical_spec: spec ?? Prisma.DbNull,
          approved_variant_id: approvedVariantId ?? null,
          // Also removes why a Manager returned the request.
          review_note: note ?? null,
          reviewed_by_user_id: jewelerId,
          reviewed_at: now,
        },
      });
      const { technicalSpec: before } = request;
      await recordAudit(tx, {
        actorUserId: jewelerId,
        action: 'QUOTE_REQUEST_ASSESSED',
        entityType: 'quote_requests',
        entityId: requestId,
        changes: {
          status: [request.status, result],
          technical_spec: [before ? toStoredSpec(before) : null, spec],
          approved_variant_id: [null, approvedVariantId ?? null],
        },
      });
      return undefined;
    });
  }

  async send(requestId: string, quote: NewQuote): Promise<QuoteChange> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.sendAs(newQuoteCode(), requestId, quote);
      } catch (error: unknown) {
        // The design is locked, so the only key that can clash is the code.
        const isTaken =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!isTaken || attempt === CODE_ATTEMPTS) throw error;
      }
    }
  }

  returnToReview(
    requestId: string,
    managerId: string,
    reason: string,
  ): Promise<QuoteChange> {
    return this.change(requestId, undefined, async ({ tx, request }) => {
      if (request.quotes.length > 0 && !waitsForRenewal(request)) {
        return QUOTE_REASONS.ALREADY_QUOTED;
      }
      if (request.status !== 'APPROVED') return QUOTE_REASONS.NOT_APPROVED;
      if (await hasPendingRequest(tx, request.designId)) {
        return QUOTE_REASONS.REQUEST_PENDING;
      }
      await tx.quote_requests.update({
        where: { id: requestId },
        data: {
          status: 'PENDING',
          approved_variant_id: null,
          reviewed_by_user_id: null,
          reviewed_at: null,
          // The numbers stay for the Jeweler to correct.
          review_note: reason,
        },
      });
      const { technicalSpec: spec, reviewedBy } = request;
      await recordAudit(tx, {
        actorUserId: managerId,
        action: 'QUOTE_REQUEST_RETURNED',
        entityType: 'quote_requests',
        entityId: requestId,
        changes: {
          status: [request.status, 'PENDING'],
          reason: [null, reason],
          // Nobody changed them yet: these are the numbers the Manager did not trust.
          technical_spec: [spec ? toStoredSpec(spec) : null, null],
          approved_variant_id: [request.approvedVariantId ?? null, null],
          reviewed_by_user_id: [reviewedBy?.userId ?? null, null],
        },
      });
      return undefined;
    });
  }

  private sendAs(
    code: string,
    requestId: string,
    quote: NewQuote,
  ): Promise<QuoteChange> {
    return this.change(requestId, undefined, async ({ tx, now, request }) => {
      const { renewal } = quote;
      const refusal = renewal
        ? whyNotRenewable(request, renewal.quoteId, now)
        : whyNotQuotable(request, now);
      if (refusal) return refusal;
      if (request.reviewedAt?.getTime() !== quote.reviewedAt?.getTime()) {
        return QUOTE_REASONS.REQUEST_CHANGED;
      }
      const { id } = await tx.quotes.create({
        data: {
          quote_code: code,
          quote_request_id: requestId,
          price_vnd: quote.priceVnd,
          price_snapshot: toPriceSnapshot(quote),
          workshop_quote: quote.workshop
            ? toStoredWorkshop(quote.workshop)
            : undefined,
          manager_note: quote.managerNote,
          expected_completion_date: new Date(quote.expectedCompletionDate),
          valid_until: quote.validUntil,
          created_by_user_id: quote.managerId,
          created_at: now,
        },
        select: { id: true },
      });
      await recordAudit(tx, {
        actorUserId: renewal?.customerId ?? quote.managerId,
        action: renewal ? 'QUOTE_RENEWED' : 'QUOTE_SENT',
        entityType: 'quotes',
        entityId: id,
        changes: {
          quote_code: [null, code],
          price_vnd: [null, Number(quote.priceVnd)],
          valid_until: [null, quote.validUntil.toISOString()],
          ...(renewal && { renewed_from: [null, renewal.quoteId] }),
        },
      });
      return undefined;
    });
  }

  private async answer(
    customerId: string,
    quoteId: string,
    work: (locked: LockedRequest, quote: SentQuote) => Promise<Outcome>,
  ): Promise<QuoteChange> {
    const requestId = await this.requestIdOf(customerId, quoteId);
    if (requestId === undefined) return QUOTE_REASONS.NOT_FOUND;
    return this.change(requestId, customerId, async (locked) => {
      const quote = locked.request.quotes.find(({ id }) => id === quoteId);
      return quote ? work(locked, quote) : QUOTE_REASONS.NOT_FOUND;
    });
  }

  private async requestIdOf(
    customerId: string,
    quoteId: string,
  ): Promise<string | undefined> {
    const row = await this.prisma.quotes.findFirst({
      where: {
        id: quoteId,
        quote_requests: { ring_designs: { customer_id: customerId } },
      },
      select: { quote_request_id: true },
    });
    return row?.quote_request_id;
  }

  /**
   * A refusal is returned, not thrown: the quotes that expired in the meantime are written down
   * either way.
   */
  private change(
    requestId: string,
    customerId: string | undefined,
    work: (locked: LockedRequest) => Promise<Outcome>,
  ): Promise<QuoteChange> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.quote_requests.findUnique({
        where: { id: requestId },
        select: { ring_design_id: true },
      });
      const design =
        found && (await lockDesign(tx, customerId, found.ring_design_id));
      if (!design) return QUOTE_REASONS.REQUEST_NOT_FOUND;
      const now = new Date();
      await expireQuotes(tx, design.id, now);
      const request = await requestOf(tx, requestId);
      const refusal = await work({ tx, now, design, request });
      return refusal ?? requestOf(tx, requestId);
    });
  }
}

async function becomeVersion(
  { tx, now, design, request: { ring } }: LockedRequest,
  status: 'DRAFT' | 'IN_CART',
): Promise<void> {
  await becomeQuotedRing(tx, design, ring, status, now);
}

async function requestOf(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<QuoteRequest> {
  const [request] = await loadRequests(tx, { id });
  return request;
}

async function hasPendingRequest(
  tx: Prisma.TransactionClient,
  designId: string,
): Promise<boolean> {
  const pending = await tx.quote_requests.findFirst({
    where: { ring_design_id: designId, status: 'PENDING' },
    select: { id: true },
  });
  return pending !== null;
}

/** A Jeweler sent back this very ring, in any version of the design. */
async function wasSentBack(
  tx: Prisma.TransactionClient,
  designId: string,
  snapshot: Prisma.InputJsonObject,
): Promise<boolean> {
  const sentBack = await tx.quote_requests.findMany({
    where: {
      ring_design_id: designId,
      status: { in: ['NEEDS_CHANGES', 'REJECTED'] },
    },
    select: { design_snapshot: true },
  });
  return sentBack.some(({ design_snapshot }) =>
    isSameRing(design_snapshot, snapshot as Prisma.JsonObject),
  );
}

function newQuoteCode(): string {
  const characters = Array.from(
    { length: CODE_LENGTH },
    () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)],
  );
  return `BG${characters.join('')}`;
}
