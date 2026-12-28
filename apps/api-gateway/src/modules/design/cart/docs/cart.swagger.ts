import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { CartDto } from '../dto/cart.response.dto';

const guestAccess = () =>
  ApiHeader({
    name: 'X-Guest-Access',
    required: false,
    description: 'Token of a guest with a verified phone number',
  });

function ApiCartRoute(summary: string, description: string, status = 200) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    guestAccess(),
    ApiOperation({ summary, description }),
    ApiSuccessResponse({ type: CartDto, status }),
    ApiUnauthorizedResponse({
      description: 'No customer, verified guest or guest session',
    }),
    ApiForbiddenResponse({
      description: '`CART_CUSTOMER_ONLY`: a staff account has no cart',
    }),
    ApiServiceUnavailableResponse(),
  );
}

const guestSession = () =>
  ApiHeader({
    name: 'X-Guest-Session',
    required: false,
    description: 'Used when there is no Bearer token and no X-Guest-Access',
  });

const itemNotFound = () =>
  ApiNotFoundResponse({ description: '`CART_ITEM_NOT_FOUND`' });

const itemRefused = (more: { conflict?: string; precondition: string }) =>
  applyDecorators(
    ApiConflictResponse({
      description: `\`CART_ITEM_CHANGED\`: another change of the item was saved first. \`CART_LIMIT_REACHED\`: at most 50 items, and 100 rings of one item. ${more.conflict ?? ''}`,
    }),
    ApiPreconditionFailedResponse({
      description: `\`CART_ITEM_NOT_AVAILABLE\`: nothing is saved. \`details\` holds every reason, the same as \`issues\` of an item. ${more.precondition}`,
    }),
  );

export function ApiGetCartDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-001] The cart',
      'Stock and the price of a Preset ring are the ones of this moment, a Custom ring has the price of its quote. No stock is held. An item that can no longer be ordered stays, with its `issues`. An empty cart is an answer, not an error.',
    ),
    guestSession(),
  );
}

export function ApiAddCartItemDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-002] Add a Preset ring',
      'Either `ringVariantId` with `stones`, or `designId`. A ring with the same blank and stones gets a higher quantity instead of a second item, unless that item is engraved. A saved design becomes an item of its own; one that is already in the cart stays as it is. Answers the whole cart.',
      201,
    ),
    guestSession(),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiForbiddenResponse({
      description:
        '`CART_CUSTOMER_ONLY`: a staff account has no cart. `DESIGN_CUSTOMER_ONLY`: `designId` without a signed-in customer.',
    }),
    ApiNotFoundResponse({
      description: '`DESIGN_NOT_FOUND`: also for a design of somebody else',
    }),
    itemRefused({
      conflict: '`DESIGN_ORDERED`: this design was already ordered.',
      precondition:
        '`CART_QUOTE_REQUIRED`: a Custom ring enters the cart with `POST /quotes/:quoteId/accept`.',
    }),
  );
}

export function ApiUpdateCartItemDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-003] Change the quantity, or the blank and stones, of an item',
      'Fewer of the same ring is always accepted, also when it is not available. Answers the whole cart.',
    ),
    guestSession(),
    ApiBadRequestResponse({
      description: 'The body is not valid. `CART_NOTHING_TO_CHANGE`',
    }),
    itemNotFound(),
    itemRefused({
      precondition:
        '`CART_EDIT_DESIGN`: the blank and stones of an engraved or Custom ring change with `PATCH /designs/:designId`.',
    }),
  );
}

export function ApiRemoveCartItemDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-004] Remove an item',
      'A ring with a name or an engraving stays among the designs, as a draft. So does a Custom ring, whose quote can be accepted again until it expires. Answers the rest of the cart.',
    ),
    guestSession(),
    itemNotFound(),
  );
}

export function ApiValidateCheckoutDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-005] Check the chosen items before ordering',
      'The cart as if it only held these items: `canCheckout`, the total and the `issues` are theirs alone. Nothing is held.',
    ),
    guestSession(),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    itemNotFound(),
  );
}

export function ApiClaimGuestCartDocs() {
  return applyDecorators(
    ApiCartRoute(
      'Move the cart of a guest session here',
      'Call it after sign-in, or after a guest verified their phone number. Items that can no longer be ordered move too, with their `issues`. Called again, it answers the cart without moving anything.',
    ),
    ApiHeader({
      name: 'X-Guest-Session',
      required: true,
      description: 'The session whose cart moves',
    }),
    ApiBadRequestResponse({ description: '`GUEST_SESSION_REQUIRED`' }),
    ApiUnauthorizedResponse({ description: '`GUEST_SESSION_INVALID`' }),
  );
}
