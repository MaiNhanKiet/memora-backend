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

const itemRefused = () =>
  applyDecorators(
    ApiConflictResponse({
      description:
        '`CART_ITEM_CHANGED`: another change of the item was saved first. `CART_LIMIT_REACHED`: at most 50 items, and 100 rings of one item.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CART_ITEM_NOT_AVAILABLE`: nothing is saved. `details` holds every reason, the same as `issues` of an item.',
    }),
  );

export function ApiGetCartDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-001] The cart',
      'Price and stock are the ones of this moment: no price is stored and no stock is held. An item that can no longer be ordered stays, with its `issues`. An empty cart is an answer, not an error.',
    ),
    guestSession(),
  );
}

export function ApiAddCartItemDocs() {
  return applyDecorators(
    ApiCartRoute(
      '[DESIG-002] Add a Preset ring',
      'Without engraving. A ring with the same blank and stones gets a higher quantity instead of a second item. Answers the whole cart.',
      201,
    ),
    guestSession(),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    itemRefused(),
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
    itemRefused(),
  );
}

export function ApiRemoveCartItemDocs() {
  return applyDecorators(
    ApiCartRoute('[DESIG-004] Remove an item', 'Answers the rest of the cart.'),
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
