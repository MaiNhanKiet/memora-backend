import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  OrderCancellationDetailDto,
  OrderCancellationSummaryDto,
} from '../dto/order-cancellation.dto';
import { StoreCashPaymentDto } from '../dto/store-cash-payment.dto';

export function ApiOrderCancellation(summary: string) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiSuccessResponse({ type: OrderCancellationSummaryDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid cancellation request or decision',
    }),
    ApiNotFoundResponse({
      description: 'Order or cancellation request not found',
    }),
    ApiConflictResponse({
      description:
        'Cancellation or the Operations proof conflicts with the current order',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations could not verify production or handover',
    }),
  );
}

export function ApiOrderCancellationDetail() {
  return applyDecorators(
    ApiOperation({
      summary: '[ORDER-ADMIN] Read a cancellation request and its progress',
      description:
        'Same guard as the decision route. Returns step, status, reason, amounts and the last error recorded while the request is stuck after approval.',
    }),
    ApiSuccessResponse({ type: OrderCancellationDetailDto, status: 200 }),
    ApiNotFoundResponse({
      description: 'Order or cancellation request not found',
    }),
  );
}

export function ApiRecordStoreCashPayment() {
  return applyDecorators(
    ApiOperation({
      summary: '[ORDER-ADMIN] Record Store cash payment (temporarily disabled)',
      description:
        'Needs ORDER_MANAGE_OPERATIONS. Since 09/12/2026 (D6) all store cash collection is switched off: every order is paid through PayOS only and this route always answers 409 CASH_NOT_ALLOWED. The route is kept so cash can be re-enabled later.',
    }),
    ApiSuccessResponse({ type: StoreCashPaymentDto, status: 201 }),
    ApiBadRequestResponse({ description: 'Invalid amount or request id' }),
    ApiNotFoundResponse({ description: 'Order not found' }),
    ApiConflictResponse({
      description:
        'CASH_NOT_ALLOWED: cash is not accepted at the moment (PayOS only). AMOUNT_DUE_CHANGED:<amount>: amount differs from the amount due. PAYOS_PAYMENT_PENDING: an open PayOS link exists. REQUEST_ID_IN_USE: the requestId was used for another payment.',
    }),
  );
}
