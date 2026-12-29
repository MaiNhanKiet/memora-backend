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
  ApiBuyerRoute,
  orderNotFound,
} from '../../../ordering/checkout-orders/docs/checkout-orders.swagger';
import { DeliveryRequestDto } from '../../../ordering/checkout-orders/dto/orders.response.dto';
import {
  ListedDeliveryRequestDto,
  SameDayPlanDto,
} from '../dto/delivery-requests.response.dto';

const UNAVAILABLE =
  '`ROUTE_SERVICE_UNAVAILABLE`: the roads cannot be asked now. `STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`. Nothing was changed, try again.';
const NOT_FOUND = '`DELIVERY_REQUEST_NOT_FOUND`';
const NOT_DELIVERABLE =
  '`DELIVERY_NOT_OPEN`, `DELIVERY_DATE_LOCKED`, `DELIVERY_PARCEL_NOT_BACK`, `DELIVERY_STORE_ONLY`: as for `PUT /orders/:orderId/delivery-appointment`.';
const INVALID = () =>
  ApiBadRequestResponse({
    description: 'Not valid. `DELIVERY_REQUEST_DATA_INVALID` with `details`',
  });

export function ApiCreateDeliveryRequestDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Ask the store for a delivery that cannot be booked alone',
      'SAME_DAY: only while `sameDayUntil` of the order is there; the store answers within the hour after it and the booked day stays until then. SUPPORT: the store proposes a day or says no. An order has one open request; it takes no place and changes no booking. The same type again: the open one.',
      `\`ADDRESS_LOOKUP_UNAVAILABLE\`: the city cannot be looked up now. ${UNAVAILABLE}`,
    ),
    ApiSuccessResponse({ type: DeliveryRequestDto }),
    INVALID(),
    orderNotFound(),
    ApiPreconditionFailedResponse({
      description:
        '`ORDER_DELIVERY_NOT_POSSIBLE`: nobody can deliver to `deliveryAddress`. `details` has the reason, as for an order.',
    }),
    ApiConflictResponse({
      description: `\`DELIVERY_REQUEST_OPEN\`: a request of the other type is open. \`SAME_DAY_CLOSED\`: too late today, a holiday, or nobody drives this afternoon. \`SAME_DAY_NOT_BOOKED\`: only what is paid and booked from tomorrow on, on no published trip, can come today. \`DELIVERY_ADDRESS_IN_AREA\`: the address has a fee, so choose it with \`PUT /orders/:orderId/fulfillment-method\`. \`DELIVERY_FEE_LOCKED\`: the balance is paid, so the address stays. ${NOT_DELIVERABLE}`,
    }),
  );
}

export function ApiCancelDeliveryRequestDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Take a request back',
      'While it is PENDING, or PROPOSED and not accepted. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: DeliveryRequestDto }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({ description: '`DELIVERY_REQUEST_ANSWERED`' }),
  );
}

export function ApiRespondDeliveryProposalDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Accept or decline the day the store proposes',
      'Accepted: the address and the fee of the proposal go to the order. While something is left to pay the day is kept until `delivery.holdExpiresAt` (HOLD) and the request stays PROPOSED: pay the balance before that, an earlier QR does not work any more. When the order is paid in full the day is BOOKED at once and takes the place of the earlier one. Repeated: the same answer.',
      `\`PAYMENT_UNAVAILABLE\`: PayOS does not say whether the open QR is paid. ${UNAVAILABLE}`,
    ),
    ApiSuccessResponse({ type: DeliveryRequestDto }),
    INVALID(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description: `\`DELIVERY_DAY_FULL\`, \`DELIVERY_DAY_NOT_BOOKABLE\`: the day is gone, the request is REJECTED and an earlier booking stays. \`DELIVERY_REQUEST_NOT_PROPOSED\`: the store has not answered yet. \`DELIVERY_REQUEST_ANSWERED\`. \`ORDER_ALREADY_PAID\`: the open QR was paid in this moment, nothing changed. \`DELIVERY_TRY_AGAIN\`. ${NOT_DELIVERABLE}`,
    }),
  );
}

function ApiStaffRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`delivery.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
  );
}

export function ApiListDeliveryRequestsDocs() {
  return applyDecorators(
    ApiStaffRoute('What customers ask for', 'The oldest first.'),
    INVALID(),
    ApiSuccessResponse({
      type: ListedDeliveryRequestDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiProposeDeliveryDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Propose a day, and maybe a fee, to a SUPPORT request',
      'Checked like a booking, but it takes no place: somebody else can still book it. The customer is told. Again with another day or fee: it takes the place of the first. An offer that is not answered ends at the cutoff of its day.',
    ),
    ApiSuccessResponse({ type: ListedDeliveryRequestDto }),
    INVALID(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description: `\`DELIVERY_DAY_NOT_BOOKABLE\`, \`DELIVERY_DAY_FULL\`: propose another day. \`DELIVERY_WAY_TOO_LONG\`: there and back takes longer than the shift, on every day. \`DELIVERY_HOLD_OPEN\`: the customer keeps a day and is paying, try again in some minutes. \`DELIVERY_FEE_LOCKED\`: paid, so without \`feeVnd\`. \`DELIVERY_REQUEST_NOT_SUPPORT\`, \`DELIVERY_REQUEST_ANSWERED\`, \`DELIVERY_TRY_AGAIN\`. ${NOT_DELIVERABLE}`,
    }),
    ApiServiceUnavailableResponse({ description: UNAVAILABLE }),
  );
}

export function ApiRejectDeliveryRequestDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Say no to a SUPPORT request',
      'The customer reads `replyNote`; a booked day stays. Repeated with the same note: the same answer.',
    ),
    ApiSuccessResponse({ type: ListedDeliveryRequestDto }),
    INVALID(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description:
        '`DELIVERY_REQUEST_ANSWERED`, `DELIVERY_REQUEST_NOT_SUPPORT`. `DELIVERY_HOLD_OPEN`: the customer accepted and is paying.',
    }),
  );
}

export function ApiPlanSameDayDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Which requests for today fit into this afternoon',
      'Everything booked for today keeps its place. As many requests as possible, then the least driving, then the earlier ones. Changes nothing.',
    ),
    ApiSuccessResponse({ type: SameDayPlanDto }),
    ApiServiceUnavailableResponse({ description: UNAVAILABLE }),
  );
}

export function ApiDecideSameDayDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Decide all requests for today at once',
      'From `decideFrom` until `decideUntil`. Those in `approve` move to this afternoon and to a trip that is not published; the others keep the day they had. Every customer is told. All or nothing. Repeated: the same answer. The answer has every request of today.',
    ),
    ApiSuccessResponse({ type: ListedDeliveryRequestDto, isArray: true }),
    INVALID(),
    ApiConflictResponse({
      description:
        '`SAME_DAY_NOT_FITTING`: `details` has one entry for each approved request without room, `field` is its order code. `SAME_DAY_DECISION_EARLY`, `SAME_DAY_DECISION_LATE`. `SAME_DAY_REQUESTS_CHANGED`: one of them is not open any more, load the list again. `DELIVERY_TRY_AGAIN`.',
    }),
    ApiServiceUnavailableResponse({ description: UNAVAILABLE }),
  );
}
