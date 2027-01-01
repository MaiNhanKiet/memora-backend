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
import { RingStockDto } from '../dto/allocations.dto';

const RING_NOT_IN_WORK =
  '`ALLOCATION_RING_NOT_IN_WORK`: the ring is not IN_PROGRESS and its order is not over, so its parts stay in it. While it waits for the check, record the failed check first.';
const STATE_CHANGED = '`ALLOCATION_STATE_CHANGED`: read the order again.';

function ApiAllocationRoute(
  summary: string,
  description: string,
  conflicts: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`inventory.manage\`. ${description} Returns that part of the ring.`,
    }),
    ApiSuccessResponse({ type: RingStockDto }),
    ApiBadRequestResponse({
      description: '`ALLOCATION_DATA_INVALID` with `details`',
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({ description: '`ALLOCATION_NOT_FOUND`' }),
    ApiConflictResponse({ description: conflicts }),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiScrapAllocationDocs() {
  return ApiAllocationRoute(
    'A part broke while the ring was made',
    'ISSUED only. Free stock takes its place at once, the earliest deposit first, and the Jeweler takes it with `POST /production/work-orders/:workOrderId/start`. When there is none, the order has a shortage and the customer is told. Not repeatable: sent twice, it writes off twice.',
    `${STATE_CHANGED} \`ALLOCATION_QUANTITY_TOO_LARGE\`: more than the allocation has. ${RING_NOT_IN_WORK}`,
  );
}

export function ApiReleaseAllocationDocs() {
  return ApiAllocationRoute(
    'Take a part away from a ring',
    'RESERVED: free again, and the ring gets the same from another lot. With `damagedQuantity` those pieces are written off and any lot can be used. A part in a blocked lot is always given up, also when no other lot has it: the order then has a shortage. ISSUED: the Jeweler brought it back, and it is in its lot again.',
    `\`ALLOCATION_NO_OTHER_LOT\`: nothing was changed; send \`damagedQuantity\`, or block the lot first. \`ALLOCATION_QUANTITY_TOO_LARGE\`. ${STATE_CHANGED} It is also the answer to \`damagedQuantity\` for an ISSUED part: scrap it. ${RING_NOT_IN_WORK}`,
  );
}
