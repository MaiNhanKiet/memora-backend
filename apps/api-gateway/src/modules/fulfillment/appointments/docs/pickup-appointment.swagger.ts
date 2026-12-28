import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PickupDayDto } from '../dto/pickup-day.dto';
import {
  DeliveryAppointmentDto,
  DeliveryChangeListDto,
  DeliveryChangeStatusDto,
  DeliveryWindowResponseDto,
  PickupAppointmentDto,
} from '../dto/pickup-appointment.dto';

export function ApiSetPickupAppointment() {
  return applyDecorators(
    ApiOperation({ summary: 'Schedule a date for pickup at the Store' }),
    ApiSuccessResponse({ type: PickupAppointmentDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'Invalid date, appointment or reason. Message PICKUP_DATE_NOT_AVAILABLE: the date is a business holiday (the after-sales holiday list).',
    }),
    ApiNotFoundResponse({
      description: 'Order not found or outside the current identity',
    }),
    ApiConflictResponse({
      description:
        'The date or appointment changed, or the order cannot be scheduled',
    }),
  );
}

export function ApiSetDeliveryAppointment() {
  return applyDecorators(
    ApiOperation({
      summary: 'Book or change a home delivery date with a pinned location',
      description:
        'B2: the booking is held until paymentDeadlineAt = min(first booking of the current unpaid cycle + 24 hours, 15:00 D-1). A reminder email goes 12 hours before when at least 12 hours remain at booking; the confirmation email states the deadline. A reschedule while unpaid does not renew the 24 hours; after a release for non-payment a new booking starts a new cycle.',
    }),
    ApiSuccessResponse({ type: DeliveryAppointmentDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'Invalid date, request ID or location. Message DELIVERY_DATE_NOT_AVAILABLE: the date is a Sunday, a business holiday (the after-sales holiday list) or more than 30 days after today (Asia/Ho_Chi_Minh).',
    }),
    ApiNotFoundResponse({
      description: 'Order not found or outside the current identity',
    }),
    ApiConflictResponse({
      description:
        'Order, date, appointment, capacity or route is no longer available (for example before E+2, past the D-1 cutoff, or the current unpaid booking is past its hold deadline). With expectedRedeliveryId: message REDELIVERY_CHANGED:<currentId|none> when the open redelivery differs. ' +
        'DELIVERY_DECLINE_LIMIT_REACHED: the customer already declined the D-1 window twice; home delivery is closed and the order goes to Store pickup.',
    }),
    ApiServiceUnavailableResponse({
      description: 'Delivery route planning is unavailable',
    }),
  );
}

export function ApiDeliveryChange(manager = false) {
  return applyDecorators(
    ApiOperation({
      summary: manager
        ? 'Approve or reject a delivery address or recipient change'
        : 'Request a delivery address or recipient change',
    }),
    ApiSuccessResponse({
      type: DeliveryChangeStatusDto,
      status: manager ? 200 : 201,
    }),
    ApiConflictResponse({
      description:
        'Delivery appointment, trip or request is no longer eligible',
    }),
  );
}

export function ApiListDeliveryChanges() {
  return applyDecorators(
    ApiOperation({
      summary:
        'List delivery address or recipient change requests of an order, newest first',
    }),
    ApiSuccessResponse({ type: DeliveryChangeListDto, status: 200 }),
    ApiNotFoundResponse({ description: 'Order not found' }),
  );
}

export function ApiRespondDeliveryWindow() {
  return applyDecorators(
    ApiOperation({
      summary:
        'Answer the D-1 delivery window (OK or NOT_AVAILABLE) until 20:00 Ho Chi Minh City on D-1',
      description:
        'expectedNoticeId names the D-1 notice answered (windowNoticeId of the delivery appointment read). ' +
        'NOT_AVAILABLE before the deadline takes the delivery off its trip while the trip is still a draft: no fee, not a failed attempt, the booking becomes CANCELLED_BY_CUSTOMER and the customer gets an invitation to choose a new date (deliveryUnscheduled true, declinesRemaining). ' +
        'At most 2 such declines per order: the second returns homeDeliveryClosed true, home delivery is closed and the order goes to Store pickup (the customer is notified). ' +
        'A trip is published only after this deadline (TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE), so an answer accepted before the deadline always finds the trip still a draft; deliveryUnscheduled false (answer only recorded) is a defensive case that does not happen in the normal flow. Idempotent per requestId.',
    }),
    ApiSuccessResponse({ type: DeliveryWindowResponseDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid request ID, answer or note',
    }),
    ApiNotFoundResponse({
      description: 'Order not found or outside the current identity',
    }),
    ApiConflictResponse({
      description:
        'WINDOW_RESPONSE_CLOSED after 20:00 on D-1; APPOINTMENT_CHANGED:<currentId> when expectedAppointmentId differs from the current scheduled delivery; WINDOW_NOTICE_CHANGED:<currentNoticeId|NONE> when expectedNoticeId is not the current D-1 notice (the trip was re-planned, or no notice was sent); or the order has no scheduled delivery; or the same request ID carries different data',
    }),
  );
}

export function ApiListPickupDay() {
  return applyDecorators(
    ApiOperation({
      summary: 'Store pickups booked on one date',
      description:
        'Requires PICKUP_HANDOVER. SCHEDULED and COMPLETED Store pickup appointments of the date, oldest booking first, with the order number, ring count, readiness, payment, invoice, latest handover session status and whether an open cancellation blocks the handover. A row whose order cannot be read now has orderKnown = false.',
    }),
    ApiBadRequestResponse({
      description: 'Invalid date, page or limit (limit at most 50)',
    }),
    ApiServiceUnavailableResponse({ description: 'Operations unavailable' }),
    ApiSuccessResponse({ type: PickupDayDto }),
  );
}
