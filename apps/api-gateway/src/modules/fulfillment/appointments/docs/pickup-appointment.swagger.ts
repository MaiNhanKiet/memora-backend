import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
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
      description: 'Invalid date, appointment or reason',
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
        'Order, date, appointment, capacity or route is no longer available (for example before E+2 or past the D-1 cutoff). With expectedRedeliveryId: message REDELIVERY_CHANGED:<currentId|none> when the open redelivery differs.',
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
        'WINDOW_RESPONSE_CLOSED after 20:00 on D-1; APPOINTMENT_CHANGED:<currentId> when expectedAppointmentId differs from the current scheduled delivery; or the order has no scheduled delivery; or the same request ID carries different data',
    }),
  );
}
