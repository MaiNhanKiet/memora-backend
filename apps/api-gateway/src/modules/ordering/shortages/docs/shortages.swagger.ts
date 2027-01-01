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
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../checkout-orders/docs/checkout-orders.swagger';
import { OrderDto } from '../../checkout-orders/dto/orders.response.dto';
import {
  MissingPartDto,
  MissingRingPartDto,
  SubstituteStoneDto,
} from '../dto/shortages.response.dto';

function ApiInventoryRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`inventory.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiListShortagesDocs() {
  return applyDecorators(
    ApiInventoryRoute(
      'Parts that are missing for paid orders',
      'One entry per blank or gemstone, the earliest deposit first. A new lot goes to the waiting rings by itself.',
    ),
    ApiSuccessResponse({
      type: MissingPartDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiAnswerShortageDocs() {
  return applyDecorators(
    ApiInventoryRoute(
      'Say when a missing part comes, or that it cannot be bought',
      'The customer is told each time the answer changes. A customer who waits is asked again when the date moved later or the part cannot be bought. The same answer again changes nothing.',
    ),
    ApiSuccessResponse({ type: MissingRingPartDto }),
    ApiBadRequestResponse({
      description:
        '`SHORTAGE_DATA_INVALID` with `details`: both or none of `expectedAt` and `unavailable`, or a day in the past',
    }),
    ApiNotFoundResponse({ description: '`SHORTAGE_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`SHORTAGE_CLOSED`: the part is there, the stone was swapped or the order is over',
    }),
  );
}

const shortageNotFound = () =>
  orderNotFound('`SHORTAGE_NOT_FOUND`: not a missing part of this order.');

export function ApiListSubstitutesDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Stones that can take the place of the missing one',
      'The same shape, size and colour, allowed for this ring and in stock now. Empty: there is none, or the missing part is a blank. Nothing is held until the customer chooses.',
    ),
    ApiSuccessResponse({ type: SubstituteStoneDto, isArray: true }),
    shortageNotFound(),
    ApiConflictResponse({
      description: '`SHORTAGE_CLOSED`: read the order again',
    }),
  );
}

export function ApiChooseForShortageDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'Wait for the missing part, take another stone, or cancel the order',
      'CANCEL is possible at once, WAIT and SUBSTITUTE after the Manager answered: see `choices`. A customer who waits can still choose another way. A cheaper stone lowers the price of the ring and what remains to be paid; the deposit stays. After CANCEL the order is REFUND_PENDING until the money is back.',
    ),
    ApiSuccessResponse({ type: OrderDto }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `SHORTAGE_DATA_INVALID` with `details`: `gemstoneId` and `expectedPriceVnd` go exactly with SUBSTITUTE',
    }),
    shortageNotFound(),
    ApiConflictResponse({
      description:
        '`details` holds a message for the customer. `SHORTAGE_CLOSED`: read the order again. `SHORTAGE_NOT_ANSWERED`. `SHORTAGE_CHOICE_NOT_POSSIBLE`: WAIT for a part that cannot be bought, or SUBSTITUTE for a blank. `SHORTAGE_SUBSTITUTE_NOT_AVAILABLE`: read the substitutes again. `ORDER_PRICE_CHANGED`: `details` holds `CURRENT_RING_PRICE_VND` with the new one in `message`. `ORDER_REFUND_OPEN`: a refund is on its way.',
    }),
  );
}
