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
import { WorkshopBlankDto } from '../dto/workshop-blanks.dto';

function ApiWorkshopBlankRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`inventory.manage\`. ${description}`,
    }),
    ApiBadRequestResponse({
      description: '`WORKSHOP_BLANK_DATA_INVALID` with `details`',
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

const notFound = () =>
  ApiNotFoundResponse({ description: '`WORKSHOP_BLANK_NOT_FOUND`' });
const stateChanged = () =>
  ApiConflictResponse({
    description: '`WORKSHOP_BLANK_STATE_CHANGED`: read it again',
  });

export function ApiListWorkshopBlanksDocs() {
  return applyDecorators(
    ApiWorkshopBlankRoute(
      'Blanks a workshop makes for one ring',
      'Newest first. `status=TO_ORDER`: rings of paid orders that still need one, the earliest deposit first. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({
      type: WorkshopBlankDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiOrderWorkshopBlankDocs() {
  return applyDecorators(
    ApiWorkshopBlankRoute(
      'Order a blank from a workshop',
      'Records what was agreed with the workshop; nothing is sent to it. Also for a ring that a Jeweler works on, once its blank is QC_FAILED or SCRAPPED. `quoted` of `status=TO_ORDER` is what to start from.',
    ),
    ApiSuccessResponse({ type: WorkshopBlankDto, status: 201 }),
    ApiNotFoundResponse({ description: '`WORKSHOP_BLANK_PART_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`WORKSHOP_BLANK_NOT_FROM_WORKSHOP`: the blank of this ring comes from the stock. `WORKSHOP_BLANK_ORDER_NOT_PROCESSING`: not paid yet, or over. `WORKSHOP_BLANK_ALREADY_ORDERED`: one is ordered or there already.',
    }),
  );
}

export function ApiChangeWorkshopBlankDocs() {
  return applyDecorators(
    ApiWorkshopBlankRoute(
      'Change what was agreed with the workshop',
      'ORDERED only. Only what is sent changes.',
    ),
    ApiSuccessResponse({ type: WorkshopBlankDto }),
    notFound(),
    stateChanged(),
  );
}

export function ApiCheckWorkshopBlankDocs() {
  return applyDecorators(
    ApiWorkshopBlankRoute(
      'The blank arrived and was checked',
      'ORDERED only. PASSED: the ring can be made. FAILED needs a reason, and another one can be ordered.',
    ),
    ApiSuccessResponse({ type: WorkshopBlankDto }),
    notFound(),
    stateChanged(),
  );
}

export function ApiCancelWorkshopBlankDocs() {
  return applyDecorators(
    ApiWorkshopBlankRoute(
      'Cancel a blank, or write off a broken one',
      'ORDERED or QC_PASSED: it is CANCELLED. ISSUED: it broke at the Jeweler and is SCRAPPED, only while the ring is worked on. Another one can be ordered; the Jeweler receives it with `POST /production/work-orders/:workOrderId/start` once it has passed its check.',
    ),
    ApiSuccessResponse({ type: WorkshopBlankDto }),
    notFound(),
    ApiConflictResponse({
      description:
        '`WORKSHOP_BLANK_STATE_CHANGED`: read it again. `WORKSHOP_BLANK_RING_NOT_IN_WORK`: the Jeweler has the blank and the ring is not in progress.',
    }),
  );
}
