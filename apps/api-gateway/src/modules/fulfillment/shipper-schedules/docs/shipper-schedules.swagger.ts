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
import { ShipperScheduleDto } from '../dto/shipper-schedules.response.dto';

function ApiScheduleRoute(
  summary: string,
  description: string,
  unavailable: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`delivery.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiBadRequestResponse({
      description: 'Not valid. `SCHEDULE_DATA_INVALID` with `details`',
    }),
    ApiServiceUnavailableResponse({ description: unavailable }),
  );
}

/** Every change: what else can be wrong is the same. */
function ApiScheduleChange(summary: string, description: string) {
  return applyDecorators(
    ApiScheduleRoute(
      summary,
      `${description} Before it is saved every booked day it touches is planned again.`,
      '`STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`, `ROUTE_SERVICE_UNAVAILABLE`: nothing was changed, try again.',
    ),
    ApiSuccessResponse({
      type: ShipperScheduleDto,
      description: '`days`: the week that starts with the changed day',
    }),
    ApiNotFoundResponse({
      description:
        '`SHIPPER_NOT_FOUND`: not an active user with the role DELIVERY_STAFF',
    }),
    ApiConflictResponse({
      description:
        '`SCHEDULE_BREAKS_BOOKINGS`: some booked orders would have no shipper; `details` has one entry for each day, `field` is the day and `message` names the orders. `SCHEDULE_HAS_TRIP`: the shipper has a trip in a shift that would end. `SCHEDULE_TRY_AGAIN`: bookings changed meanwhile. Nothing was saved.',
    }),
  );
}

export function ApiListShipperSchedulesDocs() {
  return applyDecorators(
    ApiScheduleRoute(
      'When the shippers work',
      'Every active shipper, by name.',
      '`STAFF_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`: who is a shipper or what is a holiday cannot be asked now, try again.',
    ),
    ApiSuccessResponse({ type: ShipperScheduleDto, isArray: true }),
  );
}

export function ApiSetWeeklyScheduleDocs() {
  return ApiScheduleChange(
    'Set the weekly schedule of a shipper from a day on',
    'From tomorrow on; the schedule until then stays. The same `effectiveFrom` again replaces those seven days.',
  );
}

export function ApiSetSpecialDayDocs() {
  return ApiScheduleChange(
    'Set the shift of a shipper for one day',
    'From today on. It wins over the weekly schedule.',
  );
}

export function ApiRemoveSpecialDayDocs() {
  return ApiScheduleChange(
    'Back to the weekly schedule on one day',
    'From today on. Repeated: the same answer.',
  );
}
