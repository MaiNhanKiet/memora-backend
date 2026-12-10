import { ClaimGuestCartResponseDto } from '../dto/claim-guest-cart.response.dto';
import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AbandonCartResponseDto,
  AddCartItemResponseDto,
  CartResponseDto,
  RemoveCartItemResponseDto,
  UpdateCartItemResponseDto,
  ValidateCheckoutResponseDto,
} from '../dto';

const GUEST_HEADER_DOC = ApiHeader({
  name: 'X-Guest-Session',
  required: false,
  description: 'IAM guest session token when not authenticated with Bearer JWT',
});

export function ApiGetCartDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-001] Get active cart and drafts',
      description:
        'Retrieves current active cart and ring design drafts. Auto-creates empty cart if none exists.',
    }),
    GUEST_HEADER_DOC,
    ApiSuccessResponse({
      type: CartResponseDto,
      status: 200,
      description: 'Active cart details',
    }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
  );
}

export function ApiAddCartItemDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-002] Add configured ring draft to cart',
      description:
        'Adds a ring configuration to the cart. Select the exact certifiedGemstoneId from Inventory for each certified option. The estimate uses the price of that specific gemstone.',
    }),
    GUEST_HEADER_DOC,
    ApiSuccessResponse({
      type: AddCartItemResponseDto,
      status: 201,
      description: 'Draft added to cart',
    }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
    ApiResponse({
      status: 400,
      description: 'Invalid or incompatible gemstone selection',
    }),
    ApiResponse({ status: 404, description: 'Template variant not found' }),
    ApiResponse({
      status: 409,
      description:
        'Certified gemstone unavailable or missing an active price. Guest cart: CART_CLAIM_IN_PROGRESS when the guest session is being moved by POST /cart/claim-guest (retry after it finishes); CART_ALREADY_CLAIMED when the guest cart was already moved to an account (sign in and use the account cart). GUEST_ORDER_SYNC_REQUIRED when the signed-in customer must first sync earlier guest orders (POST /identities/me/guest-orders/sync).',
    }),
    ApiResponse({ status: 422, description: 'Target size out of bounds' }),
  );
}

export function ApiUpdateCartItemDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-003] Update cart draft options',
      description:
        'Updates a ring draft and replaces gemstone selections when gemstoneSelections is provided. An empty array clears selections. ' +
        'templateVariantId switches the item to another ACTIVE variant of the same template (material change); ' +
        'if the kept or sent gemstones/size do not fit the new variant nothing is saved and the API returns ' +
        '409 VARIANT_CHANGE_CONFLICT:{"templateVariantId","size":{"current","min","max"}?,"gemstoneSlots":[{"slotNumber","gemstoneOptionId"?,"reason"}]?} ' +
        'so the customer can pick again and resend templateVariantId with new gemstoneSelections/targetSize.',
    }),
    GUEST_HEADER_DOC,
    ApiParam({
      name: 'draftId',
      description: 'UUID of the design draft inside the cart',
      example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
    }),
    ApiSuccessResponse({
      type: UpdateCartItemResponseDto,
      status: 200,
      description: 'Draft updated successfully',
    }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
    ApiResponse({
      status: 400,
      description:
        'Invalid or incompatible gemstone selection; TEMPLATE_VARIANT_NOT_IN_TEMPLATE when the variant belongs to another ring template',
    }),
    ApiResponse({
      status: 404,
      description:
        'Draft not found in active cart, or TEMPLATE_VARIANT_NOT_AVAILABLE (variant unknown or not ACTIVE)',
    }),
    ApiResponse({
      status: 409,
      description:
        'Certified gemstone unavailable or missing an active price; VARIANT_CHANGE_CONFLICT:<json> when gemstones or size do not fit the new variant. Guest cart: CART_CLAIM_IN_PROGRESS when the guest session is being moved by POST /cart/claim-guest (retry after it finishes); CART_ALREADY_CLAIMED when the guest cart was already moved to an account (sign in and use the account cart).',
    }),
    ApiResponse({ status: 422, description: 'Size out of resize bounds' }),
  );
}

export function ApiRemoveCartItemDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-004] Remove draft item from cart',
      description:
        'Removes a ring draft item from the active cart. The draft row is deleted; drafts already converted into an order keep their history through the order.',
    }),
    GUEST_HEADER_DOC,
    ApiParam({
      name: 'draftId',
      description: 'UUID of the design draft to remove',
      example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
    }),
    ApiSuccessResponse({
      type: RemoveCartItemResponseDto,
      status: 200,
      description: 'Draft removed from cart',
    }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
    ApiResponse({ status: 404, description: 'Draft not found in cart' }),
    ApiResponse({
      status: 409,
      description:
        'The draft changed or is no longer in the cart. Guest cart: CART_CLAIM_IN_PROGRESS when the guest session is being moved by POST /cart/claim-guest (retry after it finishes); CART_ALREADY_CLAIMED when the guest cart was already moved to an account (sign in and use the account cart).',
    }),
  );
}

export function ApiValidateCheckoutDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-005] Validate cart items for checkout readiness',
      description:
        'Re-validates material, gemstone availability, and price validity for 1-2 selected drafts prior to order placement. Also returns the full price lines (with a DELIVERY_FEE line of 0) and finalTotal: send finalTotal as the required expectedTotal on POST /orders (every order); for All-NONE orders (autoFinalQuoteEligible) also send confirmFinalQuote=true.',
    }),
    GUEST_HEADER_DOC,
    ApiSuccessResponse({
      type: ValidateCheckoutResponseDto,
      status: 200,
      description: 'Validation result and latest pricing',
    }),
    ApiResponse({ status: 400, description: 'Invalid draft selection' }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
    ApiResponse({
      status: 409,
      description:
        'GUEST_ORDER_SYNC_REQUIRED when the signed-in customer must first sync earlier guest orders (POST /identities/me/guest-orders/sync).',
    }),
  );
}

export function ApiAbandonCartDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-006] Abandon cart',
      description:
        'Abandons the active cart only when its ID matches expectedCartId.',
    }),
    GUEST_HEADER_DOC,
    ApiSuccessResponse({
      type: AbandonCartResponseDto,
      status: 200,
      description: 'Cart marked as abandoned',
    }),
    ApiResponse({
      status: 400,
      description: 'expectedCartId is missing or invalid',
    }),
    ApiResponse({
      status: 409,
      description: 'The current cart changed or expired',
    }),
    ApiResponse({ status: 401, description: 'Missing actor identity' }),
  );
}

export function ApiClaimGuestCartDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Move valid guest drafts into the signed-in cart',
      description:
        'Moves the guest cart as it is when this request writes (drafts added before it are moved, later guest writes are refused). ' +
        'Each guest draft is re-priced; drafts that fail revalidation are listed in issues and stay in the guest cart. ' +
        'The guest cart is then marked as claimed: guest draft writes (add, update, remove, duplicate) for that session return 409 CART_ALREADY_CLAIMED, and while the claim runs they return 409 CART_CLAIM_IN_PROGRESS. ' +
        'A repeat by the same user (for example from another tab) returns 200 with the stored result of the first claim (same cartId, drafts and issues); a different user gets 409 CART_ALREADY_CLAIMED. ' +
        'An empty guest cart is not marked, so nothing is stored. FE: run the claim from one tab only and lock the other tabs until it returns.',
    }),
    ApiBearerAuth('bearer'),
    ApiHeader({
      name: 'X-Guest-Session',
      required: true,
      description: 'Guest session token issued by IAM',
    }),
    ApiSuccessResponse({ type: ClaimGuestCartResponseDto, status: 200 }),
    ApiResponse({ status: 400, description: 'Missing guest session token' }),
    ApiResponse({
      status: 401,
      description: 'Invalid session or missing user authentication',
    }),
    ApiResponse({
      status: 409,
      description:
        'CART_ALREADY_CLAIMED when another user already claimed this guest session.' +
        ' GUEST_ORDER_SYNC_REQUIRED when the signed-in customer must first sync earlier guest orders (POST /identities/me/guest-orders/sync).',
    }),
  );
}
