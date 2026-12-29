import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../../ordering/checkout-orders/docs/checkout-orders.swagger';
import {
  DeliveryAppointmentDto,
  DeliverySlotsDto,
} from '../dto/delivery-booking.response.dto';

const UNAVAILABLE =
  '`ROUTE_SERVICE_UNAVAILABLE`: the driving times cannot be asked now. `STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`. Nothing was changed, try again.';

const NO_DAY =
  '`DELIVERY_NOT_OPEN`: the rings are not ready, or the order is collected at the store. `DELIVERY_DATE_LOCKED`: the booked day is past its cutoff (16:00 of the day before), on a trip or out. `DELIVERY_PARCEL_NOT_BACK`: the last delivery failed and the rings are not back in the store. `DELIVERY_STORE_ONLY`: it failed because of the customer too often; collect at the store. `DELIVERY_PROPOSAL_OPEN`: answer the proposal of the store first.';

export function ApiListDeliverySlotsDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'The days on which an order can be delivered',
      'For the address of the order: a shift is free when a shipper has the time for one more stop. A free shift can be taken by somebody else in the meantime.',
      UNAVAILABLE,
    ),
    ApiSuccessResponse({ type: DeliverySlotsDto }),
    orderNotFound(),
    ApiConflictResponse({ description: NO_DAY }),
  );
}

export function ApiChooseDeliveryDayDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Pick the day and the shift of a delivery',
      'While something is left to pay the place is kept until `holdExpiresAt` (HOLD): pay the balance before that. When the order is paid in full it is BOOKED at once. Another day takes the place of the earlier choice, without a new fee; while a QR of the balance is open `holdExpiresAt` stays as it was. The same day and shift again: the same answer.',
      UNAVAILABLE,
    ),
    ApiSuccessResponse({ type: DeliveryAppointmentDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    orderNotFound(),
    ApiConflictResponse({
      description: `\`DELIVERY_DAY_NOT_BOOKABLE\`: too soon, too late or a holiday. \`DELIVERY_DAY_FULL\`: pick another day or shift. \`DELIVERY_TRY_AGAIN\`: the day changed meanwhile, or the last payment is still being checked. ${NO_DAY}`,
    }),
  );
}
