import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PickupAppointmentDto } from '../dto/pickup-appointment.dto';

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
