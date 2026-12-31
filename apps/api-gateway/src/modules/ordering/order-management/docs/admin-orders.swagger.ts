import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AdminOrderDto,
  AdminOrderListItemDto,
  OrderActionCountsDto,
  OrderEventDto,
  OrderStageCountsDto,
} from '../dto/admin-orders.response.dto';

export function ApiStaffRoute(
  summary: string,
  description = '',
  permission = 'order.read',
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`${permission}\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

export const orderNotFound = () =>
  ApiNotFoundResponse({ description: '`ORDER_NOT_FOUND`' });

export function ApiListAdminOrdersDocs() {
  return applyDecorators(
    ApiStaffRoute('Orders', 'Newest first.'),
    ApiSuccessResponse({
      type: AdminOrderListItemDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiOrderStageCountsDocs() {
  return applyDecorators(
    ApiStaffRoute('How many orders are in each state'),
    ApiSuccessResponse({ type: OrderStageCountsDto }),
  );
}

export function ApiOrderActionCountsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'How many orders wait for something',
      'An order can be in several of them.',
    ),
    ApiSuccessResponse({ type: OrderActionCountsDto }),
  );
}

export function ApiGetAdminOrderDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'One order',
      'As the customer sees it, with the parts of each ring and the lots they are held from. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    orderNotFound(),
  );
}

export function ApiListOrderEventsDocs() {
  return applyDecorators(
    ApiStaffRoute('What was done to an order, and by whom', 'Newest first.'),
    ApiSuccessResponse({ type: OrderEventDto, isArray: true }),
    orderNotFound(),
  );
}

export function ApiDropOrderEngravingDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Make a ring without one of its fingerprints',
      'For a finger that gives no usable print. The ring costs the fee of this engraving less. What the customer has then paid too much waits as a REFUND in `payments`.',
      'order.manage',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({ description: 'The path or the body is not valid' }),
    ApiNotFoundResponse({
      description:
        '`ORDER_NOT_FOUND`, `ORDER_RING_NOT_FOUND`. `RING_ENGRAVING_NOT_FOUND`: nothing is engraved in this zone, or it was dropped before.',
    }),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_PROCESSING`: the deposit is not paid, or the order is ready or over. `RING_ENGRAVING_NOT_A_FINGERPRINT`. `RING_ENGRAVING_CONFIRMED`: the customer has confirmed it. `ORDER_REFUND_OPEN`: a refund is needed and another one is not finished yet.',
    }),
    ApiPreconditionFailedResponse({
      description: '`ORDER_DROP_NOT_AGREED`: `customerAgreed` is false',
    }),
  );
}

export function ApiCancelAdminOrderDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Cancel an order',
      'The whole order, also after the deposit. What is held for it goes to the orders that wait, its work orders and workshop blanks end, and `issuedParts` says what happens to the parts a Jeweler has. With a refund the order is REFUND_PENDING and a Manager still has to send the money; without one it is CANCELLED at once. Before the deposit the refund is 0. An open QR is closed at PayOS first, and a delivery day that is held or booked is given back.',
      'order.manage',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_CANCEL_NOT_POSSIBLE`: the order is out for delivery, over or already being refunded. `ORDER_REFUND_TOO_MUCH`: more than can go back. `ORDER_REFUND_OPEN`: a refund is on its way. `ORDER_ALREADY_PAID`: the deposit or the balance came this very moment; read the order again. `ORDER_BALANCE_CHANGED`: a new QR was made at the same time; try again.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CANCEL_NEEDS_CUSTOMER_AGREEMENT`: less than everything goes back; send `customerAgreed`. After `depositKeepableFrom` the deposit, and nothing else, can be kept without it. `CANCEL_NEEDS_PARTS_DECISION`: `issuedParts` is not exactly what the Jewelers have; the `field` of each detail `PART_ISSUED` is an `allocationId`, and `PART_NOT_ISSUED` is one that was sent and is not one of them. `PART_LOST`: the parcel is lost, so the part can only be `SCRAP`.',
    }),
  );
}

export function ApiResolveDeliveryFailureDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Decide what happens after a delivery that failed',
      'For an order that is DELIVERY_FAILED and whose rings are back. REDELIVER: it is READY_FOR_FULFILLMENT and the customer picks another day without paying again, or collects the rings after too many failures. REWORK: the rings wait for a Jeweler again and the order is PROCESSING; they keep their parts and serial numbers. Of a lost parcel only REWORK is possible, always for all rings: their old parts are written off, new ones are held as after a deposit, the customer pays nothing and the serial numbers are given again at the quality check. To end the order, cancel it. Repeated with the same body: the same answer.',
      'order.manage',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    ApiBadRequestResponse({
      description: 'The body is not valid, or `ringItemIds` with REDELIVER',
    }),
    ApiNotFoundResponse({
      description: '`ORDER_NOT_FOUND`, `ORDER_RING_NOT_FOUND`',
    }),
    ApiConflictResponse({
      description:
        '`ORDER_NOT_DELIVERY_FAILED`: or it was decided in another way. `ORDER_PARCEL_NOT_BACK`: take the rings back first. `ORDER_PARCEL_LOST`: REDELIVER, or the fault of the customer, for a lost parcel.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_REWORK_RINGS_REQUIRED`: the order has several rings, say which',
    }),
  );
}
