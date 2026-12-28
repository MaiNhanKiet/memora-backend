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
  WorkOrderMaterialsDto,
  WorkOrderHistoryListDto,
  WorkOrderHistoryDetailDto,
} from '../dto/work-orders.dto';

function workOrderDocs(
  summary: string,
  type: Type<unknown>,
  status = 200,
  paginated = false,
  conflict = 'The production requirements are not satisfied',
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
    ApiConflictResponse({ description: conflict }),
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
    '[PRODU-015] Read an authorized work order, its steps, incidents and locked engraving (FINGERPRINT / SOUNDWAVE: placement, hash and a 300 s presigned SVG URL; the response is sent with Cache-Control: no-store). A jeweler sees exactly the Work Orders of the assigned list (same scope); any other id answers 404 without revealing whether it exists. Jeweler view only: steps[] carry completedAt, result, note, completedByUserId (only when the jeweler completed it) and, on the LASER_ENGRAVE step, laser.activeAuthorization (own unexpired one) and laser.executions[], so a lost response can be read back. Plan C jeweler read-back: incidents[] lists open and resolved incidents (status, resolution, resolvedAt, canContinue); completedAt and qcRound; orderStatus from Commerce (UNKNOWN when Commerce does not answer); originalPackage (409 ORIGINAL_PACKAGE_MISSING when the Work Order has no package); claimContext on a CLAIM Work Order. A material step whose completion was started but not finished (lost response) carries completionPending: true and, for the jeweler who started it, pendingCompletionNote: resend POST .../steps/{stepId}/complete with that same note. J-BE-09: canResumePendingCompletion (jeweler view, with completionPending) says whether the signed-in jeweler may resend it now; when true and pendingCompletionNote is absent, resend without a note',
    ProductionWorkOrderDto,
  );
}

export function ApiWorkOrderMaterials() {
  return workOrderDocs(
    '[Plan C J-01] Materials of an assigned Work Order for its current production attempt: planned (step plan), allocated (additional allocations included), consumed and missing quantities, and MATERIAL_SHORTAGE reports with their resolution. No stock levels. Same scope as the assigned detail (ACTIVE assignment); any other id answers 404. When Commerce does not answer the read fails with 503 instead of returning an empty list',
    WorkOrderMaterialsDto,
  );
}

export function ApiWorkOrderHistory() {
  return workOrderDocs(
    "[Plan C J-03] Read-only history of the signed-in jeweler's Work Orders (own ACTIVE or ENDED assignments) active in the last 90 days, newest Work Order first. After a reassignment away from the jeweler, the live status and later work are hidden",
    WorkOrderHistoryListDto,
  );
}

export function ApiWorkOrderHistoryDetail() {
  return workOrderDocs(
    '[Plan C J-03] Read-only history of one Work Order of the history list: own assignments, only the steps the signed-in jeweler completed, QC results of this Work Order with their round, and the linked source / follow-up REWORK or REMAKE Work Orders. Any Work Order outside the history answers 404. Grants no write access',
    WorkOrderHistoryDetailDto,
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
    false,
    'REQUEST_ID_IN_USE: the requestId was already used for another incident report (other step, type, evidence or jeweler); the same requestId with the same data returns the incident created the first time. Other 409s: the step cannot accept an incident, or an incident is already open',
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
    200,
    false,
    'Retry is by state (no requestId): sending the same completion again (same jeweler, same note) returns the first result. STEP_ALREADY_COMPLETED: the step was completed by another jeweler or with another note. STEP_COMPLETION_PENDING: a material step completion with other data is in progress. Read GET /production/work-orders/{workOrderId} (steps[].completedAt, note, result) to see what was saved. Other 409s: steps out of sequence, open incident, laser step',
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
    false,
    'REQUEST_ID_IN_USE: the authorizationId already has a recorded run with another result, evidence, depth, method, machine, jeweler or Work Order; the same authorizationId with the same data returns the first result (including exceptionId). Other 409s: authorization not found, expired or of another jeweler, laser file or profile changed',
  );
}
