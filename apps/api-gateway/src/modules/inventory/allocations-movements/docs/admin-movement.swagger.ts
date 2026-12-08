import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  InventoryMovementListResponseDto,
  InventoryMovementResponseDto,
} from '../dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = ApiResponse({
  status: 403,
  description: 'Caller lacks the required permission',
});

export function ApiListInventoryMovementsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[INVEN-012] List Inventory Movement Ledger',
      description:
        'Requires permission `INVENTORY_MANAGE`. Lists the immutable inventory ledger. Filter by productionAttemptId and movementType CONSUME or WRITE_OFF to reconcile failed Final QC.',
    }),
    bearer,
    ApiSuccessResponse({
      type: InventoryMovementListResponseDto,
      status: 200,
      description:
        'Audit ledger of inventory movements retrieved successfully.',
    }),
    unauthorized,
    forbidden,
  );
}

export function ApiAdjustInventoryDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[INVEN-013] Adjust Stock Lot Quantity',
      description:
        'Requires permission `INVENTORY_MANAGE`. Manual stock correction (spoilage, shrinkage, audit discrepancy) with mandatory reason.',
    }),
    bearer,
    ApiSuccessResponse({
      type: InventoryMovementResponseDto,
      status: 200,
      description: 'Stock adjusted and ADJUSTMENT ledger entry created.',
    }),
    ApiResponse({
      status: 400,
      description: 'Adjustment would result in negative quantity on hand.',
    }),
    ApiResponse({
      status: 404,
      description: 'Target stock lot not found.',
    }),
    ApiResponse({
      status: 409,
      description:
        'QUANTITY_CHANGED:<currentQuantity> when expectedQuantity differs from the quantity on hand; LOT_STATUS_CHANGED:<currentStatus> when expectedStatus differs from the lot status; REQUEST_ID_IN_USE when requestId was used with another adjustment.',
    }),
    unauthorized,
    forbidden,
  );
}
