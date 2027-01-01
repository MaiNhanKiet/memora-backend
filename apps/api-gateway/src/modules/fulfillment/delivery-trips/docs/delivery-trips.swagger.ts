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
import {
  ListedDeliveryDayDto,
  DeliveryTripDetailDto,
  PlannedDeliveryDayDto,
} from '../dto/delivery-trips.response.dto';

const TRY_AGAIN =
  '`TRIP_TRY_AGAIN`: bookings changed meanwhile. Nothing was changed.';

const READERS = '`delivery.manage` or `store.handover`';

function ApiTripRoute(
  summary: string,
  description: string,
  permissions = '`delivery.manage`',
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires ${permissions}. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiBadRequestResponse({
      description: 'Not valid. `TRIP_DATA_INVALID` with `details`',
    }),
  );
}

/** One trip: every answer is the trip as it is now. */
function ApiOneTrip(
  summary: string,
  description: string,
  {
    conflicts,
    notFound = '`TRIP_NOT_FOUND`',
    unavailable = '`STAFF_UNAVAILABLE`: who is a shipper cannot be asked now, try again',
    permissions,
  }: {
    conflicts?: string;
    notFound?: string;
    unavailable?: string;
    permissions?: string;
  } = {},
) {
  return applyDecorators(
    ApiTripRoute(summary, description, permissions),
    ApiSuccessResponse({ type: DeliveryTripDetailDto }),
    ApiNotFoundResponse({ description: notFound }),
    ApiServiceUnavailableResponse({ description: unavailable }),
    ...(conflicts ? [ApiConflictResponse({ description: conflicts })] : []),
  );
}

export function ApiListDeliveryTripsDocs() {
  return applyDecorators(
    ApiTripRoute(
      'The trips of a day, and the bookings without one',
      'The trips of a day are made on their own once the day cannot be booked any more. Bookings that found no place wait in `unassigned`.',
      READERS,
    ),
    ApiSuccessResponse({ type: ListedDeliveryDayDto }),
  );
}

export function ApiGetDeliveryTripDocs() {
  return ApiOneTrip(
    'A trip with its stops',
    'And who could take it over from its shipper.',
    { permissions: READERS },
  );
}

export function ApiPlanDeliveryTripsDocs() {
  return applyDecorators(
    ApiTripRoute(
      'Plan the trips of a day again',
      'Every booking that is in a DRAFT or in no trip gets a place, if there is one. Published trips stay as they are; drafts are used again, and cancelled when nothing is left for them. A shift that has left is not planned.',
    ),
    ApiSuccessResponse({
      type: PlannedDeliveryDayDto,
      description: 'The day after it',
    }),
    ApiConflictResponse({
      description: `\`TRIP_DAY_OPEN\`: customers can still book the day. \`TRIP_SHIFT_LEFT\`: the last shift of the day has left. ${TRY_AGAIN}`,
    }),
    ApiServiceUnavailableResponse({
      description:
        '`STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`, `ROUTE_SERVICE_UNAVAILABLE`: nothing was changed, try again',
    }),
  );
}

export function ApiSetTripStopsDocs() {
  return ApiOneTrip(
    'Set the stops of a trip and their order',
    'Only of a DRAFT. A stop can come from another DRAFT of the same day and shift, which is cancelled when it was the last one, or from the bookings without a trip. Stops that are left out wait without a trip. To take all of them away, cancel the trip.',
    {
      conflicts: `\`TRIP_NOT_DRAFT\`. \`TRIP_SHIFT_LEFT\`: its time to leave is over. \`TRIP_STOP_NOT_POSSIBLE\`: \`details\` has one entry for each delivery that cannot be a stop of it, \`field\` is its id. \`TRIP_TOO_LONG\`: \`details\` says how many minutes it takes and how many there are. ${TRY_AGAIN}`,
      unavailable:
        '`STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`, `ROUTE_SERVICE_UNAVAILABLE`: nothing was changed, try again',
    },
  );
}

export function ApiPublishDeliveryTripDocs() {
  return ApiOneTrip(
    'Publish a trip',
    'The shipper and every customer of it are told, each customer with the time of arrival. Repeated: the same answer, and nobody is told again.',
    {
      conflicts:
        '`TRIP_NOT_DRAFT`: it has started or is cancelled. `TRIP_EMPTY`: it has no stops. `TRIP_SHIFT_LEFT`: its time to leave is over. `TRIP_TOO_EARLY`: an afternoon waits for the requests of the same day, and until they are decided (`waitingSameDayCount` of the list). `TRIP_SHIPPER_OFF`: the shipper does not work then, choose another one. `TRIP_ORDER_NOT_READY`: `details` has one entry for each order that is not ready or not paid in full, `field` is its code.',
      unavailable:
        '`STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`: nothing was changed, try again',
    },
  );
}

export function ApiReassignDeliveryTripDocs() {
  return ApiOneTrip(
    'Give a trip to another shipper',
    'Until it has started, also after its time to leave. Of a published trip both shippers are told.',
    {
      notFound:
        '`TRIP_NOT_FOUND`. `SHIPPER_NOT_FOUND`: not an active user with the role DELIVERY_STAFF',
      conflicts:
        '`TRIP_NOT_CHANGEABLE`: it has started or is cancelled. `TRIP_SHIPPER_NOT_FREE`: does not work in that shift, or has another trip in it.',
    },
  );
}

export function ApiCancelDeliveryTripDocs() {
  return ApiOneTrip(
    'Cancel a trip',
    'Until it has started. Its orders keep their day and wait without a trip. Of a published trip the shipper is told. Repeated: the same answer.',
    { conflicts: '`TRIP_NOT_CHANGEABLE`: it has started.' },
  );
}

export function ApiCloseDeliveryTripDocs() {
  return ApiOneTrip(
    'Close a trip',
    'Every parcel is delivered or back in the store. Only then the shipper can start another trip. Repeated: the same answer.',
    {
      conflicts:
        '`TRIP_NOT_STARTED`. `TRIP_PARCELS_OPEN`: `details` has one entry for each order that is still out, or neither back nor lost, `field` is its code.',
    },
  );
}
