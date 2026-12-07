import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ProductionLockDto } from '../dto/production-lock.dto';

export function ApiGetProductionLock() {
  return applyDecorators(
    ApiOperation({
      summary: '[PRODU-001] Read the active Production Lock of an owned order',
      description:
        'When the order is confirmed (All-NONE) but the lock is not created yet, returns 200 with status NOT_LOCKED and blockedReason CONFLICT or RETRYING (with blockedCode). Otherwise 404 when there is no lock.',
    }),
    ApiSuccessResponse({ type: ProductionLockDto, status: 200 }),
    ApiResponse({ status: 404, description: 'Order or active lock not found' }),
    ApiResponse({ status: 503, description: 'Order verification unavailable' }),
  );
}
