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
  DeliveryChangeStatusDto,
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
      description: 'Invalid date, request ID or location',
    }),
    ApiNotFoundResponse({
      description: 'Order not found or outside the current identity',
    }),
    ApiConflictResponse({
      description:
        'Order, date, appointment, capacity or route is no longer available. With expectedRedeliveryId: message REDELIVERY_CHANGED:<currentId|none> when the open redelivery differs.',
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
