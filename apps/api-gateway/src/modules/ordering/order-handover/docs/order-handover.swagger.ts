import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiStaffRoute,
  orderNotFound,
} from '../../order-management/docs/admin-orders.swagger';
import { AdminOrderDto } from '../../order-management/dto/admin-orders.response.dto';
import { DepositDto } from '../../payments/dto/order-payment.dto';

export function ApiOpenBalanceDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The QR code of what is left to pay, for a customer in the store',
      'The same one the customer gets with `POST /orders/:orderId/payments`. With a delivery it ends with the day that is held.',
      'store.handover',
    ),
    ApiSuccessResponse({ type: DepositDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `PAYMENT_REDIRECT_URL_NOT_ALLOWED`: an app address that is not in MOBILE_REDIRECT_URIS.',
    }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_READY`: the rings are not ready, or the order is over. `ORDER_ALREADY_PAID`: nothing is left to pay. `ORDER_BALANCE_CHANGED`: the order changed at the same time; read it again.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`DELIVERY_DATE_REQUIRED`: the order is delivered and no day is held',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`PAYMENT_UNAVAILABLE`: PayOS does not answer, try again. `SETTINGS_UNAVAILABLE`.',
    }),
  );
}

export function ApiHandOverOrderDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The customer has the rings',
      'For an order that is collected, or whose delivery failed and came back. The order is COMPLETED and the warranty of every ring starts. Repeated: the same answer.',
      'store.handover',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({
      description:
        'The body is not valid; `recipientChecked` and `ringsChecked` have to be true',
    }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_READY`: the rings are not ready, or the order is over. `HANDOVER_IS_DELIVERY`: the rings are delivered, or were.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_NOT_PAID`: `details` holds `REMAINING_VND` with what is left in `message`. Ask for the QR of the balance.',
    }),
  );
}
