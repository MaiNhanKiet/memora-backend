import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  UnbookedOverdueDeliveryDto,
  UnscheduleDeliveryResultDto,
} from '../dto/delivery-scheduling.dto';

export function ApiUnscheduleDelivery() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Remove a home-delivery booking whose trip is not released (B5)',
      description:
        'Requires DELIVERY_REASSIGN. Removes the current valid home-delivery booking, whether or not a delivery attempt exists yet (an unpaid hold included), while its trip is not released (no attempt, CREATED, or ASSIGNED on a DRAFT trip or on no trip). ' +
        'In one transaction: the booking becomes CANCELLED_BY_STORE, an existing attempt leaves its DRAFT trip (the trip revision increases) and waits for a new date, the handover QR is revoked and the reason is recorded with the Manager. ' +
        'The customer gets an email to choose a new date for free; the delivery attempt stays the same, nothing counts toward the attempt limit and Commerce credit is not touched. ' +
        'The order returns to the delivery date call list and its 30-day clock stays paused until the customer books again. Idempotent per requestId.',
    }),
    ApiParam({
      name: 'orderId',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiSuccessResponse({ type: UnscheduleDeliveryResultDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid body (reason empty or longer than 1000)',
    }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'DELIVERY_NOT_SCHEDULED: the order has no valid home-delivery booking (never booked, released, completed, already unscheduled, or the order is being cancelled). ' +
        'DELIVERY_TRIP_RELEASED: the trip was published or started, or the parcel left the Store release workflow. ' +
        'DELIVERY_UNSCHEDULE_REQUEST_CONFLICT: the requestId was used with other data (expectedAppointmentId included). ' +
        'APPOINTMENT_CHANGED:<currentId>: expectedAppointmentId differs from the current booking (the customer rebooked); read the list again.',
    }),
  );
}

export function ApiListUnbookedOverdueDeliveries() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List home deliveries without a valid booking for 30 days (B11)',
      description:
        'Requires DELIVERY_ASSIGN. Open cases only: flagged by the daily clock scan, not handed over, not switched to Store pickup, not being cancelled. ' +
        'The clock counts the time without a valid booking since the "QC passed, please book" email and pauses while a booking exists or after a Store unschedule. ' +
        'Nothing is cancelled or changed automatically. Empty while OPERATIONS_UNBOOKED_CLOCK_ENABLED is off.',
    }),
    ApiSuccessResponse({
      type: UnbookedOverdueDeliveryDto,
      isArray: true,
      paginated: true,
    }),
    ApiForbiddenResponse(),
  );
}

export function ApiRecordUnbookedOverdueNote() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Record the Manager note of a 30-day unbooked case (B11)',
      description:
        'Requires DELIVERY_ASSIGN. Replaces the note shown on the case; every note stays in the order history. Idempotent per requestId.',
    }),
    ApiParam({ name: 'orderId', schema: { type: 'string', format: 'uuid' } }),
    ApiSuccessResponse({ type: UnbookedOverdueDeliveryDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid body (note empty or longer than 1000)',
    }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({
      description:
        'UNBOOKED_DELIVERY_CASE_NOT_FOUND: the order has no flagged 30-day case',
    }),
    ApiConflictResponse({
      description:
        'UNBOOKED_DELIVERY_NOTE_CONFLICT: the requestId was used with other data',
    }),
  );
}
