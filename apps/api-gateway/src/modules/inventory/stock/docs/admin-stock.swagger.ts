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
import { StockLotDto, StockMovementDto } from '../dto/stock.dto';

function ApiStockRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`inventory.manage\`. ${description}`,
    }),
    ApiBadRequestResponse({ description: 'A field is not valid' }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

const lotNotFound = () =>
  ApiNotFoundResponse({ description: '`STOCK_LOT_NOT_FOUND`' });

export function ApiListStockLotsDocs() {
  return applyDecorators(
    ApiStockRoute(
      '[INVEN-001] Stock lots of blanks and gemstones',
      'Newest receipt first.',
    ),
    ApiSuccessResponse({ type: StockLotDto, isArray: true, paginated: true }),
  );
}

export function ApiReceiveStockLotDocs() {
  return applyDecorators(
    ApiStockRoute(
      '[INVEN-002] Receive a lot',
      'Send exactly one of `ringVariantId` and `gemstoneId`, else `400 STOCK_TARGET_INVALID`. `400 STOCK_RECEIVED_IN_FUTURE` for a later `receivedAt`. A SKU that is no longer sold can still be received. The lot and its RECEIVE movement are saved together.',
    ),
    ApiSuccessResponse({ type: StockLotDto, status: 201 }),
    ApiNotFoundResponse({ description: '`STOCK_TARGET_NOT_FOUND`' }),
    ApiConflictResponse({ description: '`LOT_CODE_EXISTS`' }),
  );
}

export function ApiBlockStockLotDocs() {
  return applyDecorators(
    ApiStockRoute(
      'Stop giving stock out of a lot',
      'What is already reserved stays reserved. A lot that is already blocked stays as it is and nothing is recorded.',
    ),
    ApiSuccessResponse({ type: StockLotDto }),
    lotNotFound(),
  );
}

export function ApiUnblockStockLotDocs() {
  return applyDecorators(
    ApiStockRoute(
      'Use a blocked lot again',
      'A lot that is already active stays as it is and nothing is recorded.',
    ),
    ApiSuccessResponse({ type: StockLotDto }),
    lotNotFound(),
  );
}

export function ApiListStockMovementsDocs() {
  return applyDecorators(
    ApiStockRoute(
      '[INVEN-012] Stock movements',
      'Newest first. Only changes of the quantity on hand: reserving is not a movement.',
    ),
    ApiSuccessResponse({
      type: StockMovementDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiAdjustStockDocs() {
  return applyDecorators(
    ApiStockRoute(
      '[INVEN-013] Correct the quantity of a lot',
      'For a stock count that differs, or pieces lost or broken in the store room. Send the change, not the new quantity. Returns the lot.',
    ),
    ApiSuccessResponse({ type: StockLotDto }),
    lotNotFound(),
    ApiPreconditionFailedResponse({
      description:
        '`STOCK_BELOW_RESERVED`: fewer pieces would be left than are reserved for orders, or fewer than 0',
    }),
  );
}
