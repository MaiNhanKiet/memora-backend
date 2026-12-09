import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiExtraModels,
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
  ProductionWorkOrderDto,
  WorkOrderPlanningOptionsResponseDto,
  ActiveProductionRoutesResponseDto,
  LaserAuthorizationResponseDto,
  LaserExecutionResponseDto,
  ProductionAssignmentDto,
  AssignedWorkOrdersDto,
  ProductionStepResultDto,
  ManagedWorkOrderSummaryDto,
  ReportedProductionIncidentDto,
  WorkOrderPreviewDto,
} from '../dto/work-orders.dto';

function workOrderDocs(
  summary: string,
  type: Type<unknown>,
  status = 200,
  paginated = false,
) {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({ summary }),
    ApiSuccessResponse({ type, status, paginated, isArray: paginated }),
    ApiBadRequestResponse({ description: 'Invalid production inputs' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({
      description: 'The required permission is missing',
    }),
    ApiNotFoundResponse({ description: 'Work order or step not found' }),
    ApiConflictResponse({
      description: 'The production requirements are not satisfied',
    }),
    ApiServiceUnavailableResponse({
      description: 'A service required for production is unavailable',
    }),
  );
}

export function ApiPreviewWorkOrder() {
  return workOrderDocs(
    '[PRODU-012] Preview a Work Order: route version, lock and the materials the system would take. Writes nothing',
    WorkOrderPreviewDto,
    200,
  );
}

export function ApiCreateWorkOrder() {
  return workOrderDocs(
    '[PRODU-012] Plan a work order for an authorized ring',
    ProductionWorkOrderDto,
    201,
  );
}

export function ApiAssignWorkOrder() {
  return workOrderDocs(
    '[PRODU-016] Assign a qualified jeweler to a work order',
    ProductionAssignmentDto,
  );
}

export function ApiListWorkOrder() {
  return workOrderDocs(
    '[PRODU-014] List work orders currently assigned to the signed-in jeweler (sales: ACTIVE assignment, CURRENT package, ACTIVE lock; claim: ACTIVE assignment). Sorted by assignedAt desc, then assignment id. Only current assignments are listed; there is no deadline field',
    AssignedWorkOrdersDto,
  );
}

export function ApiDetailsWorkOrder() {
  return workOrderDocs(
    '[PRODU-015] Read an authorized work order, its steps, incidents and locked engraving (FINGERPRINT / SOUNDWAVE: placement, hash and a 300 s presigned SVG URL; the response is sent with Cache-Control: no-store). A jeweler sees exactly the Work Orders of the assigned list (same scope); any other id answers 404 without revealing whether it exists',
    ProductionWorkOrderDto,
  );
}

export function ApiListManagedWorkOrders() {
  return workOrderDocs(
    '[PRODU-013] List sales work orders for production managers',
    ManagedWorkOrderSummaryDto,
    200,
    true,
  );
}

export function ApiReportProductionIncident() {
  return workOrderDocs(
    '[PRODU-025] Report an incident on the current assigned work step',
    ReportedProductionIncidentDto,
    201,
  );
}

export function ApiStartWorkOrder() {
  return workOrderDocs(
    '[PRODU-017] Start an assigned work order',
    ProductionWorkOrderDto,
  );
}

export function ApiStepWorkOrder() {
  return workOrderDocs(
    '[PRODU-018] Complete the next production step',
    ProductionStepResultDto,
  );
}

export function ApiCompleteWorkOrder() {
  return workOrderDocs(
    '[PRODU-019] Complete a work order and submit the attempt for Final QC',
    ProductionWorkOrderDto,
  );
}

export function ApiWorkOrderPlanningOptions() {
  return applyDecorators(
    workOrderDocs(
      'Read route options for a locked ring (orderId + ringItemId), or the ACTIVE route versions of a ring template (templateId, optional routeCode)',
      WorkOrderPlanningOptionsResponseDto,
    ),
    ApiExtraModels(ActiveProductionRoutesResponseDto),
    ApiOperation({
      summary:
        'Read route options for a locked ring (orderId + ringItemId), or the ACTIVE route versions of a ring template (templateId, optional routeCode)',
      description:
        'Requires permission PRODUCTION_PLAN. Two modes: (1) orderId + ringItemId returns the routes and eligible jewelers for a Work Order; (2) templateId (+ routeCode) returns the ACTIVE route versions a new POST would replace, including steps and effectiveFrom; pass the routeId as expectedActiveRouteId on POST. Sending both modes, routeCode without templateId, or neither mode returns 400. The data is the Work Order planning shape in mode 1 and ActiveProductionRoutesResponseDto in mode 2.',
    }),
  );
}

export function ApiAuthorizeLaserExecution() {
  return workOrderDocs(
    '[PRODU-020] Authorize the matching locked engraving',
    LaserAuthorizationResponseDto,
  );
}

export function ApiRecordLaserExecution() {
  return workOrderDocs(
    '[PRODU-021] Record an authorized engraving result',
    LaserExecutionResponseDto,
    201,
  );
}
