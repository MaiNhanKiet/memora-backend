import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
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

const wrongCode = () =>
  ApiNotFoundResponse({
    description:
      '`ORDER_NOT_FOUND`. `ORDER_PICKUP_CODE_INVALID`: wrong, replaced, expired, used, or of another order.',
  });

const codeLocked = () =>
  ApiTooManyRequestsResponse({
    description:
      '`ORDER_PICKUP_CODE_LOCKED`: too many wrong codes, wait 15 minutes',
  });

export function ApiCheckOrderPickupCodeDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The order of a scanned code',
      'Changes nothing. Look at the rings together, then use the same code for the hand-over.',
      'store.handover',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    wrongCode(),
    codeLocked(),
    ApiServiceUnavailableResponse({
      description: '`ORDER_PICKUP_CODE_UNAVAILABLE`',
    }),
  );
}

export function ApiHandOverOrderDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The customer has the rings',
      'For an order that is collected, whose delivery failed and came back, or whose booked day the store cancelled. With `pickupCode` the code of the customer is used up; without it the staff checked the person. The order is COMPLETED and the warranty of every ring starts. When the store failed or cancelled the last delivery, the delivery fee becomes 0 and a refund of it waits for a Manager to send it. Repeated: the same answer.',
      'store.handover',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({
      description:
        'The body is not valid; `recipientChecked` and `ringsChecked` have to be true',
    }),
    wrongCode(),
    codeLocked(),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_READY`: the rings are not ready, or the order is over. `HANDOVER_IS_DELIVERY`: the rings are delivered, or were.',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`SETTINGS_UNAVAILABLE`. `ORDER_PICKUP_CODE_UNAVAILABLE`: only with `pickupCode`; check the person and leave it out.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_NOT_PAID`: `details` holds `REMAINING_VND` with what is left in `message`. Ask for the QR of the balance.',
    }),
  );
}

export function ApiRefuseOrderRingsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The customer does not take the rings',
      'For rings that are ready and in the store. They wait for a Jeweler again and the order is PROCESSING; they keep their parts and serial numbers, and it costs the customer nothing. What is paid stays paid, an open QR of the balance is closed at PayOS first, and a delivery day that was only held or proposed is given back. After the next quality check the order is ready once more. To end the order, cancel it. Repeated with the same body: the same answer.',
      'order.manage',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiNotFoundResponse({
      description: '`ORDER_NOT_FOUND`, `ORDER_RING_NOT_FOUND`',
    }),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_READY`: the rings are not ready, or the order is over. `HANDOVER_IS_DELIVERY`: a delivery is booked or on its way; cancel it first. `ORDER_PARCEL_NOT_BACK`: take the rings back first. `ORDER_BALANCE_CHANGED`: a new QR was made at the same time; try again.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_REWORK_RINGS_REQUIRED`: the order has several rings, say which',
    }),
    ApiServiceUnavailableResponse({
      description: '`PAYMENT_UNAVAILABLE`: PayOS does not answer, try again',
    }),
  );
}
