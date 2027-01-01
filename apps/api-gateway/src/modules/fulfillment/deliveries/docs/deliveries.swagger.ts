import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { StaffDeliveryDto } from '../dto/deliveries.response.dto';

function ApiDeliveryRoute(
  summary: string,
  description: string,
  permission = 'delivery.manage',
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`${permission}\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiBadRequestResponse({
      description: 'Not valid. `DELIVERY_DATA_INVALID` with `details`',
    }),
  );
}

export function ApiListDeliveriesDocs() {
  return applyDecorators(
    ApiDeliveryRoute('Every delivery', 'The latest delivery day first.'),
    ApiSuccessResponse({
      type: StaffDeliveryDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiCancelDeliveryDocs() {
  return applyDecorators(
    ApiDeliveryRoute(
      'Cancel a booking that the store cannot keep',
      'The customer keeps the order and is asked to choose another day. When it was in a published trip its shipper is told. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: StaffDeliveryDto }),
    ApiNotFoundResponse({ description: '`DELIVERY_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`DELIVERY_NOT_BOOKED`: it is not booked, or it is on its way already',
    }),
  );
}

export function ApiRenewDeliveryCodeDocs() {
  return applyDecorators(
    ApiDeliveryRoute(
      'Make a new code for the customer',
      'While the rings are on their way: the old code was locked, or somebody else saw it. The customer reads the new one on the page of the order; it is not in this answer.',
    ),
    ApiSuccessResponse({ type: StaffDeliveryDto }),
    ApiNotFoundResponse({ description: '`DELIVERY_NOT_FOUND`' }),
    ApiConflictResponse({ description: '`DELIVERY_NOT_ON_THE_WAY`' }),
    ApiServiceUnavailableResponse({
      description: '`DELIVERY_CODES_UNAVAILABLE`: try again',
    }),
  );
}

export function ApiReturnDeliveryDocs() {
  return applyDecorators(
    ApiDeliveryRoute(
      'The rings are back in the store, or lost',
      'After FAILED with INTACT rings the customer picks another day, or collects them after too many failures. LOST: they do not come back, `faultParty` is MEMORA and the trip can be closed. REJECTED, DAMAGED or LOST: the order is DELIVERY_FAILED until `POST /admin/orders/:orderId/delivery-failure/resolve`. Repeated with the same body: the same answer.',
    ),
    ApiSuccessResponse({ type: StaffDeliveryDto }),
    ApiNotFoundResponse({ description: '`DELIVERY_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`DELIVERY_NOT_FAILED`: it is not FAILED or REJECTED. `DELIVERY_ALREADY_BACK`: something else was written before.',
    }),
    ApiServiceUnavailableResponse({
      description: '`SETTINGS_UNAVAILABLE`: nothing was changed, try again',
    }),
  );
}

export function ApiReturnIntactDeliveryDocs() {
  return applyDecorators(
    ApiDeliveryRoute(
      'An intact parcel is back in the store',
      'For the store staff, who checked the seal and the box. The same as `POST /admin/fulfillment/deliveries/:deliveryId/return` with INTACT. A damaged, opened or lost parcel: leave it to the Manager. Repeated with the same note: the same answer.',
      'store.handover',
    ),
    ApiSuccessResponse({ type: StaffDeliveryDto }),
    ApiNotFoundResponse({ description: '`DELIVERY_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`DELIVERY_RETURN_NEEDS_MANAGER`: nobody has said whose fault it is (`faultParty` is `null`), or the shipper reported damage or loss. `DELIVERY_NOT_FAILED`: it is not FAILED or REJECTED. `DELIVERY_ALREADY_BACK`: something else was written before.',
    }),
    ApiServiceUnavailableResponse({
      description: '`SETTINGS_UNAVAILABLE`: nothing was changed, try again',
    }),
  );
}
