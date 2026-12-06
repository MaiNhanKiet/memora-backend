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
  MaintenanceEligibilityDto,
  PurchasedMaintenancePlanDto,
} from '../dto/maintenance.dto';

const accessErrors = [
  ApiBadRequestResponse({ description: 'Invalid request' }),
  ApiUnauthorizedResponse({ description: 'Authentication required' }),
  ApiForbiddenResponse({ description: 'Missing permission' }),
  ApiServiceUnavailableResponse({
    description: 'Required service unavailable',
  }),
];

export function ApiMaintenanceEligibility() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[AFTER-014] Check purchased plan eligibility for an owned claim',
    }),
    ApiSuccessResponse({ type: MaintenanceEligibilityDto, status: 200 }),
    ApiNotFoundResponse({ description: 'Claim not found in scope' }),
    ...accessErrors,
  );
}

export function ApiListMaintenancePlans() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({ summary: '[AFTER-015] List purchased maintenance plans' }),
    ApiSuccessResponse({
      type: PurchasedMaintenancePlanDto,
      status: 200,
      isArray: true,
      paginated: true,
    }),
    ...accessErrors,
  );
}

export function ApiEnsureMaintenancePlan() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[AFTER-016] Ensure the purchased plan after pickup',
    }),
    ApiSuccessResponse({ type: PurchasedMaintenancePlanDto, status: 201 }),
    ApiSuccessResponse({ type: PurchasedMaintenancePlanDto, status: 200 }),
    ApiNotFoundResponse({ description: 'Ring not found in scope' }),
    ApiConflictResponse({
      description: 'Ring has no purchased plan or verified pickup',
    }),
    ...accessErrors,
  );
}
