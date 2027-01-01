import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  OrderDto,
  OrderListItemDto,
  OrderPickupCodeDto,
  OrderPreviewDto,
  OrderRingDto,
  OrderTimelineEntryDto,
  PlacedOrderDto,
} from '../dto/orders.response.dto';

export function ApiBuyerRoute(
  summary: string,
  description: string,
  unavailable?: string,
) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: `A signed-in customer or a guest with a verified email. ${description}`,
    }),
    ApiForbiddenResponse({
      description:
        '`ORDER_CUSTOMER_ONLY`: a staff account, or a guest without a verified email',
    }),
    ApiServiceUnavailableResponse({ description: unavailable }),
  );
}

export const orderNotFound = (more = '') =>
  ApiNotFoundResponse({
    description: `\`ORDER_NOT_FOUND\`: also for an order of somebody else. ${more}`,
  });

const audioSilent = () =>
  ApiUnprocessableEntityResponse({
    description:
      '`ENGRAVING_AUDIO_SILENT`: nothing to hear in the three seconds of a sound wave. `ENGRAVING_SEGMENT_OUT_OF_RANGE`: they are outside the recording.',
  });

export function ApiPreviewOrderDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'What an order would cost, and the engravings as they will be engraved',
      'Of chosen items of the cart (`itemIds`), or of one ring without the cart (`buyNow`), which then never goes into it. Writes nothing and holds no stock. Problems are in `issues`, not an error. Show the engravings and ask the customer to agree: they cannot change after the deposit.',
      '`DELIVERY_ROUTING_UNAVAILABLE`, `ADDRESS_LOOKUP_UNAVAILABLE`: the distance or the city cannot be looked up now; `STORE_PICKUP` works. `SETTINGS_UNAVAILABLE`. `PROCESSING_WORKER_UNAVAILABLE`: a sound wave cannot be drawn now.',
    ),
    ApiSuccessResponse({ type: OrderPreviewDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiNotFoundResponse({
      description:
        '`CART_ITEM_NOT_FOUND`: an item is not in the cart. `DESIGN_NOT_FOUND`, `QUOTE_NOT_FOUND`: of `buyNow`, also when it is of somebody else.',
    }),
    ApiConflictResponse({
      description: '`QUOTE_NOT_OPEN`, `DESIGN_ORDERED`: of `buyNow`',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CART_QUOTE_REQUIRED`: a Custom design is bought with its `quoteId`',
    }),
    audioSilent(),
  );
}

export function ApiPlaceOrderDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Place the order',
      'The rings leave the cart. With `buyNow` the cart stays as it is, and a quote is accepted together with the order; when the deposit is not paid, a design is a draft again, its quote can be accepted again while it is in time, and nothing goes into the cart. Stock is held when the deposit is paid, so another customer can be first. When PayOS does not answer, the order stands and `deposit.checkoutUrl` is null: ask with `POST /orders/:orderId/payments`.',
      '`PAYMENT_UNAVAILABLE`: PayOS is not configured. `DELIVERY_ROUTING_UNAVAILABLE`, `ADDRESS_LOOKUP_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`, `PROCESSING_WORKER_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE`. Nothing was ordered.',
    ),
    ApiSuccessResponse({ type: PlacedOrderDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `PAYMENT_REDIRECT_URL_NOT_ALLOWED`: an app address that is not in MOBILE_REDIRECT_URIS.',
    }),
    ApiNotFoundResponse({
      description:
        '`CART_ITEM_NOT_FOUND`: an item is not in the cart. `DESIGN_NOT_FOUND`, `QUOTE_NOT_FOUND`: of `buyNow`, also when it is of somebody else.',
    }),
    ApiConflictResponse({
      description:
        '`QUOTE_NOT_OPEN`, `DESIGN_ORDERED`: of `buyNow`. `ORDER_PRICE_CHANGED`: the total is not `expectedTotalVnd`; `details` holds `CURRENT_TOTAL_VND` with the new one in `message`. `ORDER_ENGRAVING_CHANGED`: the engravings are not those of `engravingToken`. `ORDER_ITEMS_CHANGED`: a ring was changed or ordered at the same time. Ask for a new preview.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CART_QUOTE_REQUIRED`: a Custom design is bought with its `quoteId`. `ORDER_ITEMS_NOT_AVAILABLE`: `details` holds all the `issues` of the preview. `ORDER_ENGRAVING_NOT_CONFIRMED`: send `engravingToken` and `engravingConfirmed`. `ORDER_STORE_VISIT_NOT_ACCEPTED`: send `storeVisitAccepted`. `ORDER_TERMS_NOT_ACCEPTED`: send `unclaimedOrderDays` of a new preview as `acceptedUnclaimedDays`.',
    }),
    audioSilent(),
  );
}

export function ApiListOrdersDocs() {
  return applyDecorators(
    ApiBuyerRoute('My orders', 'Newest first.'),
    ApiSuccessResponse({
      type: OrderListItemDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiGetOrderDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'One of my orders',
      'As it was ordered, whatever happens to the catalog. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: OrderDto }),
    orderNotFound(),
  );
}

function ApiPickupCodeRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBuyerRoute(
      summary,
      description,
      '`ORDER_PICKUP_CODE_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`',
    ),
    ApiSuccessResponse({ type: OrderPickupCodeDto }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_NO_PICKUP_CODE`: the rings do not wait in the store, or are not paid in full',
    }),
  );
}

export function ApiGetOrderPickupCodeDocs() {
  return ApiPickupCodeRoute(
    'The code to get the rings with in the store',
    'The one that is valid now (`customerActions` has COLLECT_AT_STORE). One is made when there is none, so load it again when `expiresAt` is over.',
  );
}

export function ApiRenewOrderPickupCodeDocs() {
  return ApiPickupCodeRoute(
    'Another code to get the rings with',
    'The one before it ends at once: for a code somebody else has seen.',
  );
}

export function ApiGetOrderTimelineDocs() {
  return applyDecorators(
    ApiBuyerRoute('What happened to an order', 'Oldest first.'),
    ApiSuccessResponse({ type: OrderTimelineEntryDto, isArray: true }),
    orderNotFound(),
  );
}

export function ApiGetOrderRingDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'One ring of an order',
      'The same as in `rings` of the order.',
    ),
    ApiSuccessResponse({ type: OrderRingDto }),
    orderNotFound('`ORDER_RING_NOT_FOUND`: not a ring of this order.'),
  );
}

export function ApiEnableRingMemoryDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Turn on the Digital Memory of a ring after the deposit',
      description:
        'A signed-in customer with `order.create`, for a ring whose `memoryState` is AVAILABLE, also after the order is completed. Free, for this ring alone, and it cannot be turned off. The memory is empty; find it with `GET /memory/cards`, choose a template and fill it. It can come up to a minute later. Repeated: the same answer.',
    }),
    ApiSuccessResponse({ type: OrderRingDto }),
    ApiForbiddenResponse({
      description: 'No `order.create`: staff. A guest gets 401.',
    }),
    orderNotFound('`ORDER_RING_NOT_FOUND`: not a ring of this order.'),
    ApiConflictResponse({
      description:
        '`MEMORY_NEEDS_ENGRAVING`: the ring has no fingerprint and no sound wave. `ORDER_MEMORY_NOT_OPEN`: the deposit is not paid, the order is cancelled, or the ring was given back.',
    }),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiCancelOrderDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Cancel an order before the deposit',
      'Closes the link of PayOS; rings from the cart are in the cart again, one that was bought with `buyNow` is not. Repeated: the same answer. After the deposit only the store can cancel, or the customer while a part of the order is missing (`shortages`).',
      '`PAYMENT_UNAVAILABLE`: PayOS does not say whether the deposit is paid. Nothing was changed.',
    ),
    ApiSuccessResponse({ type: OrderDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_ALREADY_PAID`: the deposit is paid, maybe this very moment; read the order again',
    }),
  );
}

export function ApiChangeFulfillmentDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Change how the order is received, the address or the recipient',
      'Send all of it again. With another method or another point on the map the delivery fee and what remains to be paid are calculated again, an open QR of the balance is closed, and a day that is held is given back. The deposit stays as it is. Another name, phone or note changes nothing else.',
      '`DELIVERY_ROUTING_UNAVAILABLE`, `ADDRESS_LOOKUP_UNAVAILABLE`: the distance or the city cannot be looked up now; `STORE_PICKUP` works. `PAYMENT_UNAVAILABLE`: PayOS does not say whether the open QR is paid. `SETTINGS_UNAVAILABLE`. Nothing was changed.',
    ),
    ApiSuccessResponse({ type: OrderDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`ORDER_FULFILLMENT_LOCKED`: the balance is paid, a delivery is booked, or the order is over. `ORDER_ALREADY_PAID`: the balance was paid this very moment. `ORDER_BALANCE_CHANGED`: the order changed at the same time; read it again.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_DELIVERY_NOT_POSSIBLE`: `details` holds `DELIVERY_OUTSIDE_CITY`, `DELIVERY_POINT_TOO_FAR` or `DELIVERY_POINT_OFF_ROAD`',
    }),
  );
}
