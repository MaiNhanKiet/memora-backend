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
  ShipperTripDetailDto,
  ShipperTripDto,
} from '../dto/shipper-trips.response.dto';

function ApiShipperRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`delivery.execute\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiBadRequestResponse({
      description:
        'Not valid. `TRIP_DATA_INVALID` or `DELIVERY_DATA_INVALID` with `details`',
    }),
  );
}

/** Every answer is the whole trip as it is now. */
function ApiOwnTrip(
  summary: string,
  description: string,
  { notFound, conflicts }: { notFound: string; conflicts?: string },
) {
  return applyDecorators(
    ApiShipperRoute(summary, description),
    ApiSuccessResponse({ type: ShipperTripDetailDto }),
    ApiNotFoundResponse({ description: notFound }),
    ...(conflicts ? [ApiConflictResponse({ description: conflicts })] : []),
  );
}

const NO_TRIP =
  '`TRIP_NOT_FOUND`: also for a trip of somebody else, a draft and a cancelled one';
const NO_STOP =
  '`DELIVERY_NOT_FOUND`: also for a stop of somebody else and of a draft';

export function ApiListOwnTripsDocs() {
  return applyDecorators(
    ApiShipperRoute('My trips', 'Only those that were given to the shipper.'),
    ApiSuccessResponse({ type: ShipperTripDto, isArray: true }),
  );
}

export function ApiGetOwnTripDocs() {
  return ApiOwnTrip(
    'One of my trips with its stops',
    'Phone numbers and addresses until it is closed.',
    { notFound: NO_TRIP },
  );
}

export function ApiStartTripDocs() {
  return ApiOwnTrip(
    'Leave the store with every parcel',
    'All customers are told. After a late start the times of arrival move, and they are told those too. Repeated: the same answer.',
    {
      notFound: NO_TRIP,
      conflicts:
        '`TRIP_PARCELS_DIFFER`: `details` has one entry for each order that is missing or not of the trip. `TRIP_NOT_TODAY`. `TRIP_STILL_OPEN`: another trip is not closed. `TRIP_ORDER_NOT_READY`: with `details`.',
    },
  );
}

export function ApiReportParcelIssueDocs() {
  return ApiOwnTrip(
    'A parcel is damaged or missing before the start',
    'The Manager is told and puts it right or takes the order off the trip; until then the trip cannot start.',
    { notFound: NO_STOP, conflicts: '`TRIP_STARTED`: it has started' },
  );
}

export function ApiAnnounceArrivalDocs() {
  return ApiOwnTrip(
    'Tell the customer that the shipper is close',
    'Once for each delivery. Repeated: the same answer, and nothing is sent.',
    {
      notFound: NO_STOP,
      conflicts: '`DELIVERY_NOT_ON_THE_WAY`: it has not left, or it is over',
    },
  );
}

export function ApiCompleteDeliveryDocs() {
  return applyDecorators(
    ApiOwnTrip(
      'The customer has the rings',
      'With the code of the customer. The order is COMPLETED and the warranty starts. Repeated after success: the same answer.',
      {
        notFound: NO_STOP,
        conflicts:
          '`DELIVERY_CODE_WRONG`: `details` says how many tries are left. `DELIVERY_CODE_LOCKED`: too many wrong ones, the Manager makes a new code. `DELIVERY_CODE_MISSING`: the customer opens the page of the order again. `DELIVERY_NOT_ON_THE_WAY`.',
      },
    ),
    ApiServiceUnavailableResponse({
      description:
        '`DELIVERY_CODES_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`: no try was counted, try again',
    }),
  );
}

export function ApiFailDeliveryDocs() {
  return applyDecorators(
    ApiOwnTrip(
      'The customer does not have the rings',
      'The customer reads the reason, not the note. The rings go back to the store. Repeated with the same body: the same answer.',
      {
        notFound: NO_STOP,
        conflicts:
          '`DELIVERY_NOT_ON_THE_WAY`: it has not left, or it ended in another way',
      },
    ),
    ApiPreconditionFailedResponse({
      description:
        '`DELIVERY_EVIDENCE_NOT_USABLE`: not a private picture this shipper uploaded',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`SETTINGS_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE`: nothing was changed, try again',
    }),
  );
}
