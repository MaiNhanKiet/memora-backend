import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../checkout-orders/docs/checkout-orders.swagger';
import { DepositDto, OrderPaymentDto } from '../dto/order-payment.dto';
import { PayosWebhookResponseDto } from '../dto/payos-webhook.dto';

export function ApiOpenDepositDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'The QR code of the open deposit',
      'The same one until the deposit closes. The link is made here when PayOS did not answer while ordering, or when the customer closed it at PayOS; stock is checked again first.',
      '`PAYMENT_UNAVAILABLE`: PayOS does not answer, try again. The order stands.',
    ),
    ApiSuccessResponse({ type: DepositDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `PAYMENT_REDIRECT_URL_NOT_ALLOWED`: an app address that is not in MOBILE_REDIRECT_URIS.',
    }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_ALREADY_PAID`: read the order again. `ORDER_DEPOSIT_CLOSED`: the time is over or the order was cancelled; the rings are in the cart again.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_ITEMS_NOT_AVAILABLE`: somebody else took the last blank or stone; `details` says which. Cancel the order to change the ring.',
    }),
  );
}

export function ApiListOrderPaymentsDocs() {
  return applyDecorators(
    ApiBuyerRoute('The payments of an order', 'Oldest first.'),
    ApiSuccessResponse({ type: OrderPaymentDto, isArray: true }),
    orderNotFound(),
  );
}

export function ApiGetOrderPaymentDocs() {
  return applyDecorators(
    ApiBuyerRoute('One payment of an order', ''),
    ApiSuccessResponse({ type: OrderPaymentDto }),
    orderNotFound('`ORDER_PAYMENT_NOT_FOUND`: not a payment of this order.'),
  );
}

export function ApiPaymentSseStreamDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiProduces('text/event-stream'),
    ApiOperation({
      summary: 'Tells at once that an order is paid',
      description:
        'A signed-in customer. Server-sent events: `connected`, `ping` every 25 seconds, and `payment.succeeded` with `orderId`, `transactionId` (the `paymentId`), `status` and `amount`. Money that is found by a check of the server comes without an event: read the order again when the time of the deposit is over.',
    }),
    ApiOkResponse({ description: 'The stream is open' }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({ description: '`ORDER_CUSTOMER_ONLY`' }),
    orderNotFound(),
  );
}

export function ApiPayosWebhookDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Notice of PayOS that money came',
      description:
        'Called by PayOS, without a token: the signature over `data` counts (HMAC-SHA256). The same notice again changes nothing and is answered the same way.',
    }),
    ApiSuccessResponse({ type: PayosWebhookResponseDto }),
    ApiBadRequestResponse({
      description:
        '`PAYOS_WEBHOOK_INVALID`: the signature is wrong or the notice cannot be read',
    }),
    ApiServiceUnavailableResponse({
      description: '`PAYMENT_UNAVAILABLE`: PayOS is not configured',
    }),
  );
}
