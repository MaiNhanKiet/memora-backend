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
import {
  FinalQuotePreviewResponseDto,
  UpdateOrderStatusResponseDto,
} from '../dto';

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

export function ApiUpdateOrderStatusDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-ADMIN-02] Update Order Production Status',
      description:
        'Requires permission ORDER_MANAGE_OPERATIONS. Validates state transition machine.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: UpdateOrderStatusResponseDto,
      description: 'Order status updated successfully',
    }),
    ApiResponse({
      status: 400,
      description: 'Invalid state machine transition',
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
        'Validates the draft totals and saved maintenance plan terms, then issues the quote and sets the order to AWAITING_FINAL_CONFIRMATION.',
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
