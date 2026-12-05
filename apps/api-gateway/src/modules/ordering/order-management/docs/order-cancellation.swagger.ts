import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { OrderCancellationSummaryDto } from '../dto/order-cancellation.dto';

export function ApiOrderCancellation(summary: string) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiSuccessResponse({ type: OrderCancellationSummaryDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid cancellation request or decision',
    }),
    ApiNotFoundResponse({
      description: 'Order or cancellation request not found',
    }),
    ApiConflictResponse({
      description:
        'Cancellation or the Operations proof conflicts with the current order',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations could not verify production or handover',
    }),
  );
}
