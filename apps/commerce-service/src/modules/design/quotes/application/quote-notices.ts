import { Injectable } from '@nestjs/common';
import type { EnqueueNotificationRequest } from '@app/contracts';
import { dayMonthYear, vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { vietnamDate } from '../../../shared/vietnam-day';
import { waitingSince } from '../domain/quote-deadline';
import { stageOf, type QuoteRequest } from '../domain/quote-request';

/**
 * Tells the next person that a request waits for them. Nobody waits for a notice, and a lost one
 * fails nothing.
 */
@Injectable()
export class QuoteNotices {
  constructor(private readonly notices: Notices) {}

  /** The customer sent it, or a Manager returned it at `returnedAt`. */
  reviewNeeded(request: QuoteRequest, returnedAt?: Date): void {
    const event = returnedAt ? `returned:${returnedAt.getTime()}` : 'sent';
    this.toStaff('JEWELER', 'QUOTE_REVIEW_NEEDED', event, request);
  }

  /** The customer gets a price when the Manager has one, everything else at once. */
  assessed(request: QuoteRequest): void {
    const event = `assessed:${request.reviewedAt?.getTime()}`;
    if (request.status === 'APPROVED') {
      this.toStaff('MANAGER', 'QUOTE_PRICING_NEEDED', event, request);
      return;
    }
    this.toCustomer(request, `quote-request:${request.id}:${event}`, {
      result: request.status === 'REJECTED' ? 'REJECTED' : 'CHANGES_REQUESTED',
    });
  }

  quoted(request: QuoteRequest): void {
    const [quote] = request.quotes;
    this.toCustomer(request, `quote:${quote.id}:sent`, {
      result: 'QUOTED',
      price: vnd(quote.priceVnd),
      validUntil: dayMonthYear(vietnamDate(quote.validUntil)),
    });
  }

  /** A Manager has to make the new price. The customer hears of it as of every quote. */
  renewalAsked(request: QuoteRequest): void {
    const [{ id }] = request.quotes;
    this.toStaff('MANAGER', 'QUOTE_PRICING_NEEDED', `renewal:${id}`, request, {
      cause: 'RENEWAL_ASKED',
    });
  }

  /** The system made the new price. Nothing for the customer, who sees it right away. */
  renewed(request: QuoteRequest): void {
    const [{ id, priceVnd }] = request.quotes;
    this.toStaff('MANAGER', 'QUOTE_PRICING_NEEDED', `renewed:${id}`, request, {
      cause: 'RENEWED',
      price: vnd(priceVnd),
    });
  }

  /** The customer should have had an answer. The Manager always hears it, the Jewelers when it is their turn. */
  overdue(request: QuoteRequest): void {
    const event = `overdue:${waitingSince(request)?.getTime()}`;
    const isInReview = stageOf(request) === 'WAITING_REVIEW';
    if (isInReview) {
      this.toStaff('JEWELER', 'QUOTE_REVIEW_NEEDED', event, request, {
        cause: 'OVERDUE',
      });
    }
    this.toStaff(
      'MANAGER',
      'QUOTE_PRICING_NEEDED',
      `${event}:manager`,
      request,
      { cause: isInReview ? 'REVIEW_OVERDUE' : 'PRICE_OVERDUE' },
    );
  }

  private toStaff(
    roleCode: string,
    notificationType: EnqueueNotificationRequest['notificationType'],
    event: string,
    request: QuoteRequest,
    variables?: Record<string, string>,
  ): void {
    void this.notices.send({
      eventKey: `quote-request:${request.id}:${event}`,
      notificationType,
      roleCode,
      variables: {
        ...nameOf(request),
        ...variables,
        actionPath: `/admin/quote-requests/${request.id}`,
      },
    });
  }

  private toCustomer(
    request: QuoteRequest,
    eventKey: string,
    variables: Record<string, string>,
  ): void {
    void this.notices.send({
      eventKey,
      notificationType: 'QUOTE_RESULT',
      userId: request.customer.userId,
      variables: {
        ...nameOf(request),
        ...variables,
        actionPath: `/designs/${request.designId}`,
      },
    });
  }
}

function nameOf({ ring, createdAt, versionNo }: QuoteRequest) {
  const day = dayMonthYear(vietnamDate(createdAt)).slice(0, 5);
  return {
    designName: ring.name ?? `Thiết kế ${day}`,
    versionNo: String(versionNo),
  };
}
