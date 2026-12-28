import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { AdminOrderSummaryDto } from '../../checkout-orders/dto';
import { AdminOrderPaymentAttentionResponseDto } from '../dto/admin-order-payment-attention.response.dto';
import { FullQuoteDetailDto } from '../../quotes/dto/quote-response.dto';
import { FinalQuotePreviewResponseDto } from '../dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = (reason?: string) =>
  ApiResponse({
    status: 403,
    description: reason ?? 'Caller lacks the required permission',
  });
const notFound = (resource: string) =>
  ApiResponse({
    status: 404,
    description: `${resource} not found`,
  });

export function ApiListAdminOrdersDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-006] List Orders for Administration',
      description:
        'Requires permission ORDER_READ_OPERATIONS. Supports filters by status, dates, search, and pagination.',
    }),
    ApiSuccessResponse({
      type: AdminOrderSummaryDto,
      isArray: true,
      paginated: true,
      description: 'Admin order list returned successfully',
    }),
    ApiResponse({ status: 400, description: 'Invalid query filters' }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
  );
}

export function ApiAdminQuoteDetailDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Staff read of one quote of an order, with its lines',
      description:
        'Requires permission ORDER_READ_OPERATIONS. Any quote of the order (PROVISIONAL or FINAL, any status), the same shape as GET /orders/{orderId}/quotes/{quoteId} without rejectedByCustomerIdentityId. 404 when the order or quote does not exist or the quote belongs to another order.',
    }),
    ApiParam({ name: 'orderId', type: String }),
    ApiParam({ name: 'quoteId', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      description: 'The quote with its items',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Quote'),
  );
}

export function ApiOrderStageCountsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Order counts per stage (Manager sidebar)',
      description:
        'Requires permission ORDER_READ_OPERATIONS. Returns { DEPOSIT_DESIGN, QUOTE_PAYMENT, PRODUCTION, HANDOVER, CLOSED }; each number equals the total of GET /admin/orders?stage=<code> with no other filter.',
    }),
    ApiResponse({ status: 200, description: 'Counts by stage code' }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
  );
}

export function ApiOrderActionCountsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Counts of the Manager order work queues',
      description:
        'Requires permission ORDER_READ_OPERATIONS. Returns { DECIDE_CANCELLATION, CONFIRM_REFUND, RESOLVE_PRODUCTION, RECONCILE_PAYMENT, CREATE_FINAL_QUOTE, CALL_DELIVERY_DATE }. Each number equals the total of GET /admin/orders?needsAction=<code>.',
    }),
    ApiResponse({ status: 200, description: 'Counts by queue code' }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
  );
}

export function ApiOrderEventsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Business events of one order (history tab)',
      description:
        'Requires permission ORDER_READ_OPERATIONS. { events: [{ at, type, actorRole?, actorUserId?, amount?, detail? }], operationsEventsAvailable }, oldest first. Commerce types: ORDER_CREATED, PAYMENT_SUCCEEDED, REFUND_SUCCEEDED (detail = payment stage), QUOTE_ISSUED, QUOTE_ACCEPTED, QUOTE_REJECTED (detail = quote type), CANCELLATION_REQUESTED, CANCELLATION_APPROVED, CANCELLATION_REJECTED, FULFILLMENT_MODE_CHANGED, ORDER_CANCELLED. Operations types: PRODUCTION_LOCKED, QC_PASSED, QC_FAILED, OUT_FOR_DELIVERY, DELIVERY_FAILED (detail = reason code), DELIVERED, HANDED_OVER (detail = handover type). Only real records; no free text. operationsEventsAvailable=false when Operations could not be read (Commerce events are still returned).',
    }),
    ApiParam({ name: 'orderId', type: String }),
    ApiResponse({ status: 200, description: 'Events, oldest first' }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Order'),
  );
}

export function ApiGetAdminOrderDetailsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-ADMIN-01] Get Admin Order Details',
      description:
        'Requires permission ORDER_READ_OPERATIONS. Returns complete operational details, customer identity info, and payment records.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: AdminOrderPaymentAttentionResponseDto,
      description: 'Admin order details returned successfully',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Order'),
  );
}

export function ApiPreviewFinalQuoteDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Preview the Final Quote lines Commerce will validate (Staff)',
      description:
        'Requires permission ORDER_MANAGE_OPERATIONS, like creating the quote. Read-only: Commerce builds the catalog lines for the current ring item versions from the current prices, including the stone of every GEMSTONE line (ringItemId, slotNumber, gemstoneOptionId, optionName, certifiedGemstoneId, certificateNumber) and the totals. Send items[] back unchanged as the body items of POST /admin/orders/{orderId}/quotes (the gemstone field is accepted and ignored). maintenanceItems are added by Commerce and must not be sent.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: FinalQuotePreviewResponseDto,
      description: 'Final quote lines for the order',
    }),
    ApiResponse({
      status: 409,
      description:
        'Same errors as creating the quote: the order is not ready for a final quote (a ring item has no current version ready) or a catalog price is missing.',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Order'),
  );
}

export function ApiCreateFinalQuoteDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-011] Create Final Quote Draft (Staff)',
      description:
        'Send the catalog price lines for the current ring item versions. Commerce verifies their prices, adds selected maintenance plans, and calculates the subtotal and total. Use adjustmentAmount for separate adjustments.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      status: 201,
      description: 'Final quote draft created successfully',
    }),
    ApiResponse({
      status: 400,
      description: 'Line items are missing, invalid, or refer to another order',
    }),
    ApiResponse({
      status: 409,
      description:
        'A catalog line is missing or has changed in price, or the order is not ready for a final quote. Also REQUEST_ID_IN_USE when requestId was already used with another payload or order.',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Order'),
  );
}

export function ApiUpdateFinalQuoteDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-012] Update Final Quote Draft (Staff)',
      description:
        'Commerce verifies changed catalog lines in the draft, regenerates selected maintenance plans, and recalculates the totals.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({ name: 'quoteId', description: 'Quote UUID', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      description: 'Final quote updated successfully',
    }),
    ApiResponse({
      status: 400,
      description:
        'Quote is not a DRAFT final quote or a line item refers to another order',
    }),
    ApiResponse({
      status: 409,
      description:
        'The quote or catalog prices have changed, or the order is not ready. With expectedRevision: message QUOTE_REVISION_CHANGED:<currentRevision> when the draft changed.',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Quote or order'),
  );
}

export function ApiPublishFinalQuoteDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-013 Part A] Publish Final Quote to Customer (Staff)',
      description:
        'Validates the draft totals and saved maintenance plan terms, then issues the quote. final-quote-pay-to-confirm (2026-12-11): an order with fingerprint or soundwave rings goes straight to AWAITING_P2 (the customer pays P2 against the ISSUED quote; the paid P2 records the Final Confirmation and starts the Production Lock; the customer may still reject the quote until a P2 payment starts). An All-NONE order goes to AWAITING_FINAL_CONFIRMATION for the customer to confirm.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({ name: 'quoteId', description: 'Quote UUID', type: String }),
    ApiSuccessResponse({
      type: FullQuoteDetailDto,
      description: 'Final quote published to customer successfully',
    }),
    ApiResponse({ status: 400, description: 'Quote is not in DRAFT status' }),
    ApiResponse({
      status: 409,
      description:
        'The quote is stale or the order or its ring versions are not ready. With expectedRevision: message QUOTE_REVISION_CHANGED:<currentRevision> when the draft changed after the client read it.',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Quote or order'),
  );
}
