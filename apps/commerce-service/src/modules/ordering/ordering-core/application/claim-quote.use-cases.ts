import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ClaimQuoteAction,
  type AcceptServiceQuoteRequest,
  type AcceptServiceQuoteResponse,
  type ListAdminClaimQuotesRequest,
  type ListAdminClaimQuotesResponse,
  type ClaimPaymentAttempt,
  type ListClaimPaymentsRequest,
  type ListClaimPaymentsResponse,
  type ListClaimQuotesRequest,
  type ListClaimQuotesResponse,
} from '@app/contracts';
import {
  OPERATIONS_CLAIM_ACCESS,
  requirePaidClaimDecision,
  requireClaimQuoteAccess,
  type OperationsClaimAccess,
} from './operations-claim-access.port';
import { mapQuoteToDetail } from './ordering.mapper';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';

@Injectable()
export class ListClaimQuotesUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claimAccess: OperationsClaimAccess,
  ) {}

  async execute(
    request: ListClaimQuotesRequest,
  ): Promise<ListClaimQuotesResponse> {
    await requireClaimQuoteAccess(
      this.claimAccess,
      request.claimId,
      request.actor,
      ClaimQuoteAction.VIEW_QUOTE,
    );

    const quotes = await this.repository.findClaimQuotes(request.claimId);
    return {
      quotes: quotes.map((q) => mapQuoteToDetail(q)),
    };
  }
}

/**
 * Customer read of the service-fee payment attempts of a claim. Same owner check as the payment
 * link route (a non-owner gets the same 404); read-only, never creates or changes an attempt.
 */
@Injectable()
export class ListClaimPaymentsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claimAccess: OperationsClaimAccess,
  ) {}

  async execute(
    request: ListClaimPaymentsRequest,
  ): Promise<ListClaimPaymentsResponse> {
    await requireClaimQuoteAccess(
      this.claimAccess,
      request.claimId,
      request.actor,
      ClaimQuoteAction.VIEW_QUOTE,
    );
    const now = Date.now();
    const rows = await this.repository.findClaimServiceFeePayments(
      request.claimId.toLowerCase(),
    );
    return {
      payments: rows.map((row): ClaimPaymentAttempt => {
        const checkoutUrl =
          row.status === 'PENDING' &&
          (!row.expiresAt || row.expiresAt.getTime() > now)
            ? readCheckoutUrl(row.metadataJson)
            : undefined;
        return {
          transactionId: row.id,
          quoteId: row.quoteId ?? '',
          status: row.status,
          amount: row.amount,
          createdAt: row.requestedAt.toISOString(),
          ...(row.expiresAt ? { expiresAt: row.expiresAt.toISOString() } : {}),
          ...(row.status === 'SUCCEEDED' && row.completedAt
            ? { paidAt: row.completedAt.toISOString() }
            : {}),
          ...(checkoutUrl ? { checkoutUrl } : {}),
        };
      }),
    };
  }
}

function readCheckoutUrl(metadata: unknown): string | undefined {
  if (typeof metadata !== 'object' || metadata === null) return undefined;
  const url = (metadata as { checkoutUrl?: unknown }).checkoutUrl;
  return typeof url === 'string' && url.length > 0 ? url : undefined;
}

/** Staff scope: same quote data as the customer read, without the ownership check. */
@Injectable()
export class ListAdminClaimQuotesUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ListAdminClaimQuotesRequest,
  ): Promise<ListAdminClaimQuotesResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.claimId))
      throw new BadRequestException('Claim ID must be a UUID');
    const claimId = request.claimId.toLowerCase();
    const [quotes, payments] = await Promise.all([
      this.repository.findClaimQuotes(claimId),
      this.repository.findClaimQuotePayments(claimId),
    ]);
    const byQuote = new Map(payments.map((p) => [p.quoteId, p]));
    return {
      quotes: quotes.map((quote) => {
        const payment = byQuote.get(quote.id);
        return {
          quote: mapQuoteToDetail(quote),
          paymentStatus: payment?.paymentStatus ?? 'UNPAID',
          paidAmount: payment?.paidAmount ?? 0,
          refundedAmount: payment?.refundedAmount ?? 0,
          pendingAmount: payment?.pendingAmount ?? 0,
        };
      }),
    };
  }
}

@Injectable()
export class AcceptServiceQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claimAccess: OperationsClaimAccess,
  ) {}

  async execute(
    request: AcceptServiceQuoteRequest,
  ): Promise<AcceptServiceQuoteResponse> {
    if (!isUUID(request.quoteId)) {
      throw new BadRequestException('Quote ID must be a UUID');
    }

    const customerIdentityId = await requireClaimQuoteAccess(
      this.claimAccess,
      request.claimId,
      request.actor,
      ClaimQuoteAction.ACCEPT_QUOTE,
    );

    const quote = await this.repository.findClaimQuoteById(
      request.claimId,
      request.quoteId,
    );
    if (!quote) {
      throw new NotFoundException(
        `Service quote ${request.quoteId} for claim ${request.claimId} not found`,
      );
    }

    if (quote.quoteType !== 'SERVICE') {
      throw new BadRequestException(
        `Quote is not a SERVICE quote (type: '${quote.quoteType}')`,
      );
    }

    if (quote.status !== 'ISSUED' && quote.status !== 'ACCEPTED') {
      throw new BadRequestException(
        `Only ISSUED service quotes can be accepted. Current status: '${quote.status}'`,
      );
    }

    if (
      quote.status === 'ISSUED' &&
      quote.validUntil &&
      quote.validUntil < new Date()
    ) {
      throw new BadRequestException(
        `Service quote expired on ${quote.validUntil.toISOString()}`,
      );
    }

    const decisionEventId = await requirePaidClaimDecision(
      this.claimAccess,
      request.claimId,
    );
    const updated = await this.repository.acceptClaimQuote({
      claimId: request.claimId,
      quoteId: quote.id,
      decisionEventId,
      customerIdentityId,
    });

    return {
      success: true,
      quoteId: updated.id,
      status: updated.status,
      acceptedAt: (updated.acceptedAt ?? new Date()).toISOString(),
    };
  }
}
