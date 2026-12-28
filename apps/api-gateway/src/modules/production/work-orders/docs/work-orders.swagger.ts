import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AdminWorkOrderDto,
  AdminWorkOrderSummaryDto,
  JewelerLoadDto,
  ProductionCountsDto,
  RingToMakeDto,
  WorkOrderDto,
  WorkOrderSummaryDto,
} from '../dto/work-orders.response.dto';

function ApiWorkRoute(summary: string, needs: string, description = '') {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({ summary, description: `Requires ${needs}. ${description}` }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

const ASSIGN = '`production.assign`';
const ASSIGN_OR_QC = '`production.assign` or `production.qc`';
const EXECUTE = '`production.execute`';

const NOT_FOUND = '`WORK_ORDER_NOT_FOUND`';
const STATE_CHANGED = '`WORK_ORDER_STATE_CHANGED`: read it again.';
const NOT_A_JEWELER =
  '`WORK_ORDER_JEWELER_NOT_AVAILABLE`: not an active Jeweler.';
const DELAY_REASON =
  '`WORK_ORDER_DELAY_REASON_REQUIRED`: `dueDate` is later than the day the customer was told, which is the `message` of the detail `PROMISED_DATE`; send `delayReason`.';

const invalidBody = () =>
  ApiBadRequestResponse({
    description: '`WORK_ORDER_DATA_INVALID` with `details`',
  });

export function ApiListRingsToMakeDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Rings that wait for a Jeweler',
      ASSIGN,
      'Rings of paid orders without an open work order: those that are ready first, then the oldest deposit.',
    ),
    ApiSuccessResponse({ type: RingToMakeDto, isArray: true, paginated: true }),
  );
}

export function ApiListJewelersDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Jewelers and what they have to do',
      ASSIGN,
      'Active ones only, the one with the least open work first. `503 STAFF_UNAVAILABLE`: try again.',
    ),
    ApiSuccessResponse({ type: JewelerLoadDto, isArray: true }),
  );
}

export function ApiAssignWorkOrderDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Give a ring to a Jeweler',
      ASSIGN,
      'The Jeweler is told. A `dueDate` that is later than the day the customer was told needs a `delayReason`, and the customer is told too. `503 STAFF_UNAVAILABLE`: nobody was given the ring, try again.',
    ),
    ApiSuccessResponse({ type: AdminWorkOrderDto, status: 201 }),
    invalidBody(),
    ApiNotFoundResponse({ description: '`WORK_ORDER_RING_NOT_FOUND`' }),
    ApiConflictResponse({
      description: `\`WORK_ORDER_ALREADY_OPEN\`: somebody has the ring. \`WORK_ORDER_RING_NOT_WAITING\`: the order is not being made, or the ring is done. ${NOT_A_JEWELER}`,
    }),
    ApiPreconditionFailedResponse({
      description: `\`WORK_ORDER_RING_NOT_READY\`: \`details\` has everything that is missing, as \`blocks\` of the list of rings. ${DELAY_REASON}`,
    }),
  );
}

export function ApiListWorkOrdersDocs() {
  return applyDecorators(
    ApiWorkRoute('Work orders', ASSIGN_OR_QC, 'Newest first.'),
    ApiSuccessResponse({
      type: AdminWorkOrderSummaryDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiGetWorkOrderDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'One work order',
      ASSIGN_OR_QC,
      'The ring, its parts and lots, the artwork and every check. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: AdminWorkOrderDto }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
  );
}

export function ApiChangeWorkOrderDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Change the Jeweler, the day or the instructions',
      ASSIGN,
      'Only what is sent. Another Jeweler: ASSIGNED and IN_PROGRESS only, and both are told. A later day than the customer was told needs a `delayReason`, and the customer is told too. Empty `instructions` remove them. Nothing changes when all is as before.',
    ),
    ApiSuccessResponse({ type: AdminWorkOrderDto }),
    invalidBody(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({ description: `${STATE_CHANGED} ${NOT_A_JEWELER}` }),
    ApiPreconditionFailedResponse({ description: DELAY_REASON }),
  );
}

export function ApiResolveWorkOrderIssueDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Resolve the issue of a work order',
      ASSIGN,
      'The Jeweler is told and can go on. A broken part is scrapped first with `POST /admin/inventory/allocations/:allocationId/scrap`.',
    ),
    ApiSuccessResponse({ type: AdminWorkOrderDto }),
    invalidBody(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description: `\`WORK_ORDER_NO_ISSUE\`: it has none. ${STATE_CHANGED}`,
    }),
  );
}

export function ApiRecordQcCheckDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Check a ring',
      '`production.qc`',
      'PENDING_QC only. PASSED: the ring gets its serial number, and the order is READY_FOR_FULFILLMENT when it was the last ring. FAILED needs a note: the same work order goes back to the Jeweler, and the parts stay with them.',
    ),
    ApiSuccessResponse({ type: AdminWorkOrderDto }),
    invalidBody(),
    ApiForbiddenResponse({
      description:
        '`WORK_ORDER_OWN_WORK`: nobody checks a ring they made. Or no permission.',
    }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({ description: STATE_CHANGED }),
  );
}

export function ApiProductionDashboardDocs() {
  return applyDecorators(
    ApiWorkRoute('How much is to be made', ASSIGN),
    ApiSuccessResponse({ type: ProductionCountsDto }),
  );
}

export function ApiListOwnWorkOrdersDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'My work, now and before',
      EXECUTE,
      'Newest first. No price and no customer.',
    ),
    ApiSuccessResponse({
      type: WorkOrderSummaryDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiGetOwnWorkOrderDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'What to make',
      EXECUTE,
      'The parts with their lots, the artwork and every check. The work of another Jeweler is not found. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: WorkOrderDto }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
  );
}

export function ApiStartWorkDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'All parts were received',
      EXECUTE,
      'The parts leave the stock and the work begins. Pressed again: the same answer, and only parts that came later are taken.',
    ),
    ApiSuccessResponse({ type: WorkOrderDto }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description: `\`WORK_ORDER_ISSUE_OPEN\`: a Manager has to resolve the issue first. ${STATE_CHANGED}`,
    }),
    ApiPreconditionFailedResponse({
      description: '`WORK_ORDER_PARTS_MISSING` with all of them in `details`',
    }),
  );
}

export function ApiReportWorkIssueDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'Something is wrong',
      EXECUTE,
      'ASSIGNED and IN_PROGRESS. The Managers are told, and the work cannot be finished until one of them resolves it.',
    ),
    ApiSuccessResponse({ type: WorkOrderDto }),
    invalidBody(),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({ description: STATE_CHANGED }),
  );
}

export function ApiCompleteWorkDocs() {
  return applyDecorators(
    ApiWorkRoute(
      'The ring is made and checked by its Jeweler',
      EXECUTE,
      'It waits for the check of a Manager, who is told. Pressed again: the same answer.',
    ),
    ApiSuccessResponse({ type: WorkOrderDto }),
    ApiNotFoundResponse({ description: NOT_FOUND }),
    ApiConflictResponse({
      description: `\`WORK_ORDER_ISSUE_OPEN\`: a Manager has to resolve the issue first. ${STATE_CHANGED}`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`WORK_ORDER_PARTS_MISSING`: a part is missing or was not received; `details` has all of them',
    }),
  );
}
