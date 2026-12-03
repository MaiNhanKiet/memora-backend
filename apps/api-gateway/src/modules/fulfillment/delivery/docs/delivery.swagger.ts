import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AssignedDeliveriesDto,
  DeliveryAssignmentDto,
  DeliverySummaryDto,
} from '../dto/delivery.dto';

function ApiDeliveryErrors() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiResponse({ status: 400, description: 'Invalid request' }),
    ApiResponse({ status: 401, description: 'Authentication required' }),
    ApiResponse({
      status: 403,
      description: 'Role or permission does not allow this action',
    }),
    ApiResponse({
      status: 503,
      description: 'A required service is temporarily unavailable',
    }),
  );
}

export function ApiCreateDelivery() {
  return applyDecorators(
    ApiOperation({
      summary: '[FULFI-006] Create the first delivery task for an order',
    }),
    ApiSuccessResponse({ type: DeliverySummaryDto, status: 201 }),
    ApiResponse({ status: 404, description: 'Order not found' }),
    ApiResponse({
      status: 409,
      description:
        'Order conditions are unmet or a conflicting task already exists',
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiListDeliveries() {
  return applyDecorators(
    ApiOperation({
      summary: '[FULFI-007] List sale delivery tasks for a manager',
    }),
    ApiSuccessResponse({
      type: DeliverySummaryDto,
      isArray: true,
      paginated: true,
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiAssignDelivery() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[FULFI-008] Assign the first delivery task to an eligible delivery staff member',
    }),
    ApiParam({
      name: 'deliveryId',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiSuccessResponse({ type: DeliveryAssignmentDto }),
    ApiResponse({ status: 404, description: 'Delivery task not found' }),
    ApiResponse({
      status: 409,
      description: 'The assignee or delivery task is ineligible',
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiListAssignedDeliveries() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[FULFI-009] List delivery tasks assigned to the signed-in staff member',
    }),
    ApiSuccessResponse({ type: AssignedDeliveriesDto }),
    ApiDeliveryErrors(),
  );
}
