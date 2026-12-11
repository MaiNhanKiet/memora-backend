import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ConfirmFinalQuoteResponseDto,
  FinalConfirmationDetailDto,
  FullQuoteDetailDto,
  RejectFinalQuoteResponseDto,
} from '../dto';

import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = (reason?: string) =>
  ApiResponse({
    status: 403,
    description: reason ?? 'Caller lacks the required permission or ownership',
  });
const notFound = (resource: string) =>
  ApiResponse({
    status: 404,
    description: `${resource} not found`,
  });

export function ApiListOrderQuotesDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-010] List Quotes associated with Order',
      description:
        'Returns provisional quote and any subsequent final quotes with price version references.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      isArray: true,
      description: 'List of quotes returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Order'),
  );
}

export function ApiGetOrderQuoteByIdDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-013 Part B] Get specific quote details',
      description:
        'Retrieves quote line items, adjustments, delivery amount, and total breakdown.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({ name: 'quoteId', description: 'Quote UUID', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      description: 'Quote details returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Quote or order'),
  );
}

export function ApiConfirmFinalQuoteDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-014] Customer confirms Final Quote',
      description:
        'Accept the active ISSUED final quote. All-NONE orders (Final Quote issued by a Manager) advance to AWAITING_P1: pay P1 = 30% through PayOS within 24 hours of this confirmation; the Production Lock is created only after P1 succeeds. final-quote-pay-to-confirm (2026-12-11): an order with personalization no longer needs this call; publishing its Final Quote already moves it to AWAITING_P2 and paying P2 confirms the quote (this call then answers 409).',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: ConfirmFinalQuoteResponseDto,
      description: 'Final quote confirmed successfully',
    }),
    ApiResponse({
      status: 400,
      description:
        'The quote cannot be confirmed or retried. A Final Quote never expires by date (validUntil is informational)',
    }),
    ApiResponse({
      status: 409,
      description:
        'The final quote is stale, no longer active, or has ring versions that are not ready',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Quote or order'),
  );
}

export function ApiRejectFinalQuoteDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    bearer,
    ApiOperation({
      summary: '[ORDER-015 Part B] Customer rejects Final Quote',
      description:
        'The customer (or a verified guest who owns the order) rejects the final quote with a reason. All-NONE orders return to PENDING_FINAL_QUOTE. Personalized orders return to DESIGN_IN_PROGRESS; final-quote-pay-to-confirm (2026-12-11): such an order may reject in AWAITING_P2 only until a P2 payment starts (409 P2_PAYMENT_STARTED once a P2 payment is PENDING or SUCCEEDED).',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: RejectFinalQuoteResponseDto,
      description: 'Final quote rejected and order reverted for revision',
    }),
    ApiResponse({ status: 400, description: 'Rejection reason is required' }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Quote or order'),
  );
}

export function ApiGetOrderFinalConfirmationsDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-015 Part A] List Final Confirmations for Order',
      description:
        'Returns immutable confirmation audit records showing exactly what customer approved.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: FinalConfirmationDetailDto,
      isArray: true,
      description: 'Confirmations list returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Order'),
  );
}
