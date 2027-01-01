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
import { PriceItemDto, PriceVersionDto } from '../dto/price-item.dto';

function ApiPriceRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`price.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiListPriceItemsDocs() {
  return applyDecorators(
    ApiPriceRoute(
      '[PRICI-002] What has a price',
      'Newest first. Each item has the price in effect now and the next scheduled one.',
    ),
    ApiSuccessResponse({ type: PriceItemDto, isArray: true, paginated: true }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiCreatePriceItemDocs() {
  return applyDecorators(
    ApiPriceRoute(
      '[PRICI-003] Give a material, template, variant, gemstone or engraving type a price',
      'Send exactly the reference `priceType` needs. With `amountVnd` the first price is saved together with the item.',
    ),
    ApiSuccessResponse({ type: PriceItemDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        '`PRICE_TARGET_INVALID`, `PRICE_DATE_IN_PAST`, `PRICE_AMOUNT_INVALID` (also `effectiveFrom` without `amountVnd`)',
    }),
    ApiNotFoundResponse({ description: '`PRICE_TARGET_NOT_FOUND`' }),
    ApiConflictResponse({
      description: '`PRICE_ITEM_EXISTS`: add a version to that item instead',
    }),
  );
}

export function ApiListPriceVersionsDocs() {
  return applyDecorators(
    ApiPriceRoute(
      '[PRICI-004] Price history of one item',
      'Latest start first, scheduled prices included.',
    ),
    ApiSuccessResponse({
      type: PriceVersionDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: '`priceItemId` is missing' }),
    ApiNotFoundResponse({ description: '`PRICE_ITEM_NOT_FOUND`' }),
  );
}

export function ApiCreatePriceVersionDocs() {
  return applyDecorators(
    ApiPriceRoute(
      '[PRICI-005] Change a price, now or on a date',
      'The price before it ends where this one starts, and this one ends where the next scheduled price starts. The same start as a scheduled price replaces the amount of that price. A price that has been in effect never changes. No approval: it counts at once.',
    ),
    ApiSuccessResponse({ type: PriceVersionDto, status: 201 }),
    ApiBadRequestResponse({
      description: '`PRICE_DATE_IN_PAST`, `PRICE_AMOUNT_INVALID`',
    }),
    ApiNotFoundResponse({ description: '`PRICE_ITEM_NOT_FOUND`' }),
    ApiConflictResponse({
      description: '`PRICE_CHANGED_CONCURRENTLY`: read the prices again',
    }),
  );
}
