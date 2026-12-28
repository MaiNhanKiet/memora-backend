import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AcceptServiceQuoteResponseDto,
  ListAdminClaimQuotesResponseDto,
  ClaimQuoteSummaryDto,
} from '../dto/claim-quotes.dto';
import { ListClaimPaymentsResponseDto } from '../dto/claim-payments.dto';
import { ClaimServiceQuotePreviewDto } from '../dto/manage-claim-service-quote.dto';
import { PaymentLinkResponseDto } from '../../payments/dto/payment-link.dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = ApiResponse({
  status: 403,
  description: 'Caller lacks the required permission or ownership',
});
const notFound = (resource: string) =>
  ApiResponse({
    status: 404,
    description: `${resource} not found`,
  });
const unavailable = ApiResponse({
  status: 503,
  description:
    'After-sales verification or payment reconciliation is unavailable',
});

export function ApiListAdminClaimQuotes() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Staff view of the service quotes of a claim',
      description:
        'Needs CLAIM_SERVICE_QUOTE_MANAGE. Same data as the customer quote view (lines, carriedOverAmount, amountDue on the current quote) without the ownership check, plus the payment status of each quote version.',
    }),
    ApiParam({ name: 'claimId', description: 'Claim UUID', type: String }),
    ApiSuccessResponse({
      type: ListAdminClaimQuotesResponseDto,
      description:
        'Service quotes retrieved successfully; `data` is `{ quotes: [...] }`, an empty list is `{ quotes: [] }`',
    }),
    ApiResponse({ status: 400, description: 'Invalid claim ID' }),
    unauthorized,
    forbidden,
  );
}

export function ApiManageClaimServiceQuote() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Issue, revise or cancel the approved service quote',
      description: [
        'Needs CLAIM_SERVICE_QUOTE_MANAGE. `decisionEventId` must be the current approved decision (see `activeDecision` on the claim timeline). Call `POST /admin/claims/{claimId}/service-quotes/preview` first and send its `previewToken` as `expectedPreviewToken`.',
        'Money rules:',
        '- REVISE to a higher total: the customer accepts the new version and pays the difference (credit already paid carries over).',
        '- REVISE to a lower total: the surplus refund is recorded when the customer accepts the new version.',
        '- VOID: the refund of the paid amount is recorded immediately.',
        '- A Work Order starts and completes only when the current quote is fully paid.',
        '- REVISE and VOID are blocked while a Work Order of the claim is IN_PROGRESS (409 WORK_ORDER_IN_PROGRESS).',
        'Response `data` is the resulting quote version (for VOID, the cancelled quote).',
      ].join('\n'),
    }),
    ApiParam({ name: 'claimId', description: 'Claim UUID', type: String }),
    ApiSuccessResponse({
      type: ClaimQuoteSummaryDto,
      description: 'Quote issued, revised or cancelled',
    }),
    ApiResponse({
      status: 400,
      description:
        'Invalid body: unknown action, bad UUID, quantity outside 1-99, or VOID without a reason',
    }),
    unauthorized,
    forbidden,
    ApiResponse({
      status: 409,
      description: [
        'Conflict, nothing written. Message is one of:',
        '- stale `expectedQuoteId` (The current service quote has changed), or ISSUE while a quote is still open',
        '- no valid price (The approved service price is unavailable)',
        '- decision changed (The current approved service decision is required)',
        '- `QUOTE_PREVIEW_CHANGED:<currentToken>`: price, decision, current quote status or the paid/pending service-fee money changed since the preview (for example the customer paid in between); re-preview or retry with the token',
        '- `WORK_ORDER_IN_PROGRESS`: REVISE or VOID while the Work Order is IN_PROGRESS',
      ].join('\n'),
    }),
    unavailable,
  );
}

export function ApiPreviewClaimServiceQuote() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Preview the service quote ISSUE or REVISE would create',
      description:
        'Needs CLAIM_SERVICE_QUOTE_MANAGE. Read-only: runs the same pricing as POST service-quotes (approved decision, active SERVICE price versions, resize material surcharge, per-stone quantity) and writes nothing. VOID cannot be previewed. `previewToken` goes back as `expectedPreviewToken` on the write call.',
    }),
    ApiParam({ name: 'claimId', description: 'Claim UUID', type: String }),
    ApiSuccessResponse({
      type: ClaimServiceQuotePreviewDto,
      description: 'Preview computed',
    }),
    ApiResponse({ status: 400, description: 'Invalid body or claim ID' }),
    unauthorized,
    forbidden,
    ApiResponse({
      status: 409,
      description:
        'Same conflicts as POST service-quotes: stale expectedQuoteId or open quote, no valid price, decision changed',
    }),
    unavailable,
  );
}

export function ApiListClaimQuotes() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-024] View service quotes for a post-purchase claim',
      description:
        'Retrieves the service quotes for a claim after Operations verifies the requester.',
    }),
    ApiParam({
      name: 'claimId',
      description: 'Claim UUID',
      type: String,
      example: 'c1b81e4b-70c1-4ebc-b391-4770ff901111',
    }),
    ApiSuccessResponse({
      type: ClaimQuoteSummaryDto,
      isArray: true,
      description: 'Service quotes retrieved successfully',
    }),
    ApiResponse({
      status: 400,
      description: 'Invalid claim ID or parameters',
    }),
    unauthorized,
    forbidden,
    notFound('Claim'),
    unavailable,
  );
}

export function ApiAcceptServiceQuote() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary:
        '[ORDER-025] Customer accepts a service quote for a post-purchase claim',
      description:
        'Accepts an ISSUED service quote linked to the specified claimId. Changes status to ACCEPTED and records customer acceptance timestamp.',
    }),
    ApiParam({
      name: 'claimId',
      description: 'Claim UUID',
      type: String,
      example: 'c1b81e4b-70c1-4ebc-b391-4770ff901111',
    }),
    ApiParam({
      name: 'quoteId',
      description: 'Quote UUID',
      type: String,
      example: 'd0b81e4b-70c1-4ebc-b391-4770ff906666',
    }),
    ApiSuccessResponse({
      type: AcceptServiceQuoteResponseDto,
      status: 201,
      description: 'Service quote accepted successfully',
    }),
    ApiResponse({
      status: 400,
      description: 'Quote is expired or not in ISSUED status',
    }),
    unauthorized,
    forbidden,
    notFound('Claim or quote'),
    ApiResponse({
      status: 409,
      description: 'The service quote is no longer current or actionable',
    }),
    unavailable,
  );
}

export function ApiListClaimPayments() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'List the service-fee payment attempts of a claim',
      description:
        'Read-only list for the claim owner, newest first: transactionId, quoteId, status, amount, createdAt, expiresAt, paidAt and checkoutUrl. checkoutUrl is only present while the attempt is PENDING and not expired. Never creates or changes an attempt. A caller who does not own the claim gets the same 404 as the payment link route.',
    }),
    ApiParam({
      name: 'claimId',
      description: 'Claim UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: ListClaimPaymentsResponseDto,
      description: 'Service-fee payment attempts of the claim',
    }),
    ApiResponse({ status: 400, description: 'Invalid claim ID' }),
    unauthorized,
    forbidden,
    notFound('Claim'),
    unavailable,
  );
}

export function ApiCreateClaimPaymentLink() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-026] Create PayOS payment link for claim service quote',
      description:
        'Creates or reuses a PayOS link for the accepted service quote matching expectedQuoteId and returns the remaining amount.',
    }),
    ApiParam({
      name: 'claimId',
      description: 'Claim UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: PaymentLinkResponseDto,
      status: 201,
      description: 'Current claim payment link',
    }),
    ApiResponse({
      status: 400,
      description:
        'Invalid claim ID or request; message PAYMENT_REDIRECT_URL_NOT_ALLOWED when returnUrl or cancelUrl uses an app scheme not listed in MOBILE_REDIRECT_URIS',
    }),
    unauthorized,
    forbidden,
    notFound('Claim or quote'),
    ApiResponse({
      status: 409,
      description:
        'The quote has changed, no payment is due, or an existing payment must be reconciled. With expectedAmountDue: message AMOUNT_DUE_CHANGED:<currentAmountDue> (0 when nothing remains) when the amount due differs.',
    }),
    unavailable,
  );
}
