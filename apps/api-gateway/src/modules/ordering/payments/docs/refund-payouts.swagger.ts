import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import {
  RefundDestinationsDto,
  RefundPayoutPreviewDto,
  RefundPayoutViewDto,
} from '../dto/refund-payouts.dto';

// C3 (WP10, approved 2026-12-09): refunds paid back through PayOS Payout ("chi ho").

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const managerOnly = ApiResponse({
  status: 403,
  description:
    'Manager with ORDER_MANAGE_OPERATIONS only (same guard as confirm-settlement)',
});
const refundParam = ApiParam({
  name: 'refundTransactionId',
  description: 'Claim or order cancellation refund (transactionType REFUND)',
  format: 'uuid',
});

export function ApiListMyRefundDestinations() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[C3] Refund destinations of my order',
      description:
        'Accounts that paid this order through PayOS (bank, last 4 digits, payer name, amount), read from PayOS now. Send one sourceTransactionId as refundDestinationTransactionId when requesting a cancellation; required when selectionRequired is true. Signed-in users need ORDER_CANCEL_REQUEST_OWN.',
    }),
    ApiSuccessResponse({ type: RefundDestinationsDto }),
    ApiResponse({ status: 400, description: 'Invalid order id' }),
    ApiResponse({
      status: 403,
      description: 'Missing ORDER_CANCEL_REQUEST_OWN',
    }),
    ApiResponse({
      status: 404,
      description: 'Order not found for this customer',
    }),
  );
}

export function ApiListRefundDestinations() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[C3] Refund destinations of an order (Store staff)',
      description:
        'Same list as the customer view. Store staff pick refundDestinationTransactionId for a staff-created refund with the customer and record how the customer confirmed it (refundDestinationNote).',
    }),
    ApiSuccessResponse({ type: RefundDestinationsDto }),
    ApiResponse({ status: 400, description: 'Invalid order id' }),
    unauthorized,
    ApiResponse({
      status: 403,
      description: 'Missing ORDER_MANAGE_OPERATIONS',
    }),
    ApiResponse({ status: 404, description: 'Order not found' }),
  );
}

export function ApiPreviewRefundPayout() {
  return applyDecorators(
    bearer,
    refundParam,
    ApiOperation({
      summary: '[C3] Preview a PayOS payout of a refund',
      description:
        'Masked destination (read from PayOS payment information now), account-name lookup result (when configured; returns verificationId valid 5 minutes), payout balance and fee estimate (estimateCredit, paid by MEMORA). blockers lists why the payout cannot be sent; canSubmit is true when it is empty. Never moves money.',
    }),
    ApiSuccessResponse({ type: RefundPayoutPreviewDto }),
    ApiResponse({ status: 400, description: 'Invalid refund id' }),
    unauthorized,
    managerOnly,
    ApiResponse({
      status: 404,
      description: 'Claim or cancellation refund not found',
    }),
    ApiResponse({
      status: 409,
      description: 'The cancellation no longer matches the approved refund',
    }),
  );
}

export function ApiCreateRefundPayout() {
  return applyDecorators(
    bearer,
    refundParam,
    ApiOperation({
      summary: '[C3] Pay a refund back through PayOS Payout',
      description:
        'One Manager approves any amount. Re-reads the destination from PayOS, checks lookup, balance and the order total collected minus refunded, then sends one payout of the full refund amount with requestId as the idempotency key. A refund has at most one payout in flight or succeeded; a failed payout returns the refund to the manual path and is never replaced automatically.',
    }),
    ApiSuccessResponse({ type: RefundPayoutViewDto, status: 201 }),
    ApiResponse({
      status: 400,
      description: 'Invalid refund, request or verification id',
    }),
    unauthorized,
    managerOnly,
    ApiResponse({
      status: 404,
      description: 'Claim or cancellation refund not found',
    }),
    ApiResponse({
      status: 409,
      description:
        'PAYOUT_DISABLED, PAYOUT_UNRESOLVED, REFUND_ALREADY_PAID_OUT, REFUND_NOT_PENDING, MANUAL_SETTLEMENT_IN_PROGRESS, REFUND_AMOUNT_NOT_PAYABLE, REFUND_NOT_AUTHORIZED, REFUND_DESTINATION_REQUIRED, REFUND_DESTINATION_INVALID, PAYER_ACCOUNT_INCOMPLETE, BANK_UNKNOWN, CONFLICTING_PAYERS, PAYOS_UNAVAILABLE, ACCOUNT_LOOKUP_MISCONFIGURED, ACCOUNT_LOOKUP_REQUIRED, ACCOUNT_NAME_MISMATCH, PAYOUT_BALANCE_INSUFFICIENT, REFUND_EXCEEDS_COLLECTED, REFUND_AMOUNT_CHANGED, PAYOUT_REQUEST_ID_REUSED',
    }),
    ApiResponse({
      status: 503,
      description: 'VietQR bank directory or PayOS payout balance unavailable',
    }),
  );
}

export function ApiRefreshRefundPayout() {
  return applyDecorators(
    bearer,
    ApiParam({
      name: 'payoutId',
      description: 'MEMORA payout id (payoutId in the payout view)',
      format: 'uuid',
    }),
    ApiOperation({
      summary: '[C3] Refresh a refund payout from PayOS',
      description:
        'Reads the payout from PayOS (by id, or by referenceId when the create call never returned) and applies it: SUCCEEDED settles the refund, FAILED/CANCELLED/REJECTED/REVERSED return it to the manual path. The worker does the same every 2 minutes with backoff for 7 days.',
    }),
    ApiSuccessResponse({ type: RefundPayoutViewDto }),
    ApiResponse({ status: 400, description: 'Invalid payout id' }),
    unauthorized,
    managerOnly,
    ApiResponse({ status: 404, description: 'Payout not found' }),
    ApiResponse({
      status: 409,
      description:
        'PAYOUT_NOT_CONFIGURED, or PAYOUT_NOT_FOUND_AT_PROVIDER (reconcile in the PayOS dashboard; never create a replacement)',
    }),
    ApiResponse({
      status: 503,
      description: 'PayOS payout status unavailable',
    }),
  );
}
