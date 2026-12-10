import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AdminOrderDetailsResponseDto,
  AdminOrderSummaryDto,
  CancelOrderResponseDto,
  CreateOrderResponseDto,
  OrderDetailsResponseDto,
  RingItemDetailResponseDto,
  ConfirmRingItemDesignResponseDto,
  ListRingItemVersionsResponseDto,
  RingItemVersionStatusResponseDto,
  UpdateCurrentRingItemVersionResponseDto,
} from '../dto';

import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = (reason?: string) =>
  ApiResponse({
    status: 403,
    description: reason ?? 'Caller lacks the required permission or ownership',
  });
const notFound = (resource: string) =>
  ApiResponse({
    status: 404,
    description: `${resource} not found`,
  });

export function ApiCreateOrderDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-001] Create Order from selected ring design drafts',
      description:
        'Converts 1-2 selected drafts into an Order with Ring Items, Version V1 snapshot, and Provisional Quote. ' +
        'Sets initial status to AWAITING_P1 (for FP/SW rings) or PENDING_FINAL_QUOTE (for All-NONE rings). ' +
        'For FP/SW, use the current privacyNoticeVersion from GET /api/v1/personalization/policies/current. ' +
        'Certified gemstones selected in the cart are held for 15 minutes. If any cannot be held, all selected drafts remain in the cart. ' +
        'Selected drafts are converted and detached from active cart upon success. ' +
        'expectedTotal is required for every order: send finalTotal from POST /cart/validate-checkout. The transaction re-prices the selected drafts and, if their total differs, fails with 409 PRICE_CHANGED:<newTotal> before anything is written (no order, no P1 obligation, the drafts stay in the cart). ' +
        'All-NONE with confirmFinalQuote=true and expectedTotal: in the same transaction the system issues the Final Quote (delivery fee 0, no expiry), records the customer confirmation and reserves certified stones, then the order waits in AWAITING_P1: pay P1 = 30% of the Final Quote through PayOS within 24 hours of this confirmation (see nextPayment, stage DEPOSIT_P1). The Production Lock is created only after P1 succeeds; an unpaid order is cancelled automatically and the stones and blanks are released. The remaining 70% (P3) is paid through PayOS when the order is READY_FOR_HANDOVER. ' +
        'If a price, blank stock or a certified stone is unavailable the order is still created and waits for a Manager Final Quote (finalQuoteStatus PENDING_MANAGER + finalQuoteReason). Replaying the same requestId returns the same order, quote and confirmation.',
    }),
    ApiSuccessResponse({
      type: CreateOrderResponseDto,
      status: 201,
      description:
        'Order created. Provisional Quote by default; with confirmFinalQuote on an All-NONE order the Final Quote and confirmation are created too (finalQuoteStatus CONFIRMED, status AWAITING_P1, nextPayment DEPOSIT_P1) or the order waits for the Manager (PENDING_MANAGER; nothing is collected until the customer confirms the Manager Final Quote).',
    }),
    ApiResponse({
      status: 400,
      description:
        'Invalid payload (including a missing expectedTotal), invalid draft count, or missing Pre-P1 consent for personalized items',
    }),
    unauthorized,
    forbidden('Guest checkout is not permitted for personalized rings'),
    notFound('One or more selected drafts not found or not in cart'),
    ApiResponse({
      status: 409,
      description:
        'The privacy notice changed, a selected draft or price changed, or a certified gemstone became unavailable. Reload the affected data before placing the order again. ' +
        'Optional guards: message DRAFT_CHANGED:<draftId> when an expectedDrafts entry no longer matches; REQUEST_ID_IN_USE when requestId was already used with another payload or owner; PRICE_CHANGED:<newTotal> when the re-priced total of the selected drafts, or with confirmFinalQuote the fresh Final Quote total, differs from expectedTotal (nothing is created; validate the cart again and confirm the new total). GUEST_ORDER_SYNC_REQUIRED when the signed-in customer must first sync earlier guest orders (POST /identities/me/guest-orders/sync).',
    }),
    ApiResponse({
      status: 503,
      description:
        'The current privacy notice could not be verified for FP/SW checkout. Retry later.',
    }),
  );
}

export function ApiListOrdersDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-002] List customer orders',
      description:
        'Returns paginated list of orders owned by the current customer or verified guest.',
    }),
    ApiSuccessResponse({
      type: AdminOrderSummaryDto,
      isArray: true,
      paginated: true,
      description: 'List of orders returned successfully',
    }),
    ApiResponse({
      status: 400,
      description: 'Invalid pagination query parameters',
    }),
    unauthorized,
  );
}

export function ApiGetOrderByIdDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-003] Get Order Details by ID',
      description:
        'Returns complete order details including ring items, pricing, current quote, and active stage.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: OrderDetailsResponseDto,
      description: 'Order details returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Order'),
  );
}

export function ApiGetOrderTimelineDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-004] Get Order Timeline & Production Stage-Gates',
      description:
        'Returns historical events and current stage gates. The source is RECORDED for a stored timestamp and DERIVED for a stage inferred from the current order status.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: AdminOrderDetailsResponseDto,
      description: 'Order timeline and stage gates returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Order'),
  );
}

export function ApiGetRingItemDetailsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-007] Get Ring Item Details in Order',
      description:
        'Returns the locked specifications and, when ready for handover, the verified certificates of any equivalent replacement stones.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: RingItemDetailResponseDto,
      description: 'Ring item details returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Order or ring item'),
  );
}

export function ApiListRingItemVersionsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-008] List Design Iteration Versions for a Ring Item',
      description:
        'Returns version history (V1, V2, V3...) oldest first. Each version carries id, versionNo, status, isCurrent (true only for the current version), memoryEnabled (always true or false), revision, revisionKind (INITIAL | CUSTOMER_EDIT | MANAGER_REQUESTED), submittedAt, customerConfirmedAt and parentVersionId, plus designEdit (quota 1, which buttons are allowed) for FINGERPRINT/SOUNDWAVE items. designEdit is absent for NONE items.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: ListRingItemVersionsResponseDto,
      description: 'List of ring item versions returned successfully',
    }),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Order or ring item'),
  );
}

export function ApiUpdateCurrentRingItemVersionDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-009] Customer updates current version draft specs',
      description:
        'Allows customer to adjust target size, change reason or memory flag while current version is in DRAFT. gemstoneSelections may swap the option of existing ordinary stone slots (same slot and group, no stock check, certified stones untouched, 400 otherwise). memoryEnabled false is applied, and targetSize 0 returns 400 (neither is ignored). memoryEnabled sent alone changes only the Digital Memory flag of the current FINGERPRINT/SOUNDWAVE version in any version status until the Final Confirmation: no new version, the customer edit quota is not used and the price does not change. The response keeps the wire names (versionId, versionNo, updatedAt).',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: UpdateCurrentRingItemVersionResponseDto,
      description: 'Version updated successfully',
    }),
    ApiResponse({
      status: 400,
      description:
        'Version is not DRAFT for a size, reason or stone change; targetSize is not greater than 0; or memoryEnabled true on a NONE ring item',
    }),
    ApiResponse({
      status: 409,
      description:
        'VERSION_CHANGED:<currentVersionId> when expectedVersionId is not the current version; VERSION_CONTENT_CHANGED:<currentRevision> when expectedRevision no longer matches the version content; MEMORY_CHANGE_LOCKED when a memory-only change comes after the Final Confirmation; or the version is no longer editable.',
    }),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Current version draft not found'),
  );
}

const designErrors = (codes: string) =>
  ApiResponse({ status: 409, description: codes });

export function ApiOpenRingItemDesignDraftDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[V1/V2] Customer opens a design revision draft',
      description:
        'FINGERPRINT/SOUNDWAVE only, while the order is in the design phase. Current SUBMITTED (not IN_REVIEW) or unconfirmed MANAGER_APPROVED opens a CUSTOMER_EDIT draft (needs the one customer edit; a SUBMITTED base becomes WITHDRAWN). CHANGES_REQUESTED opens a MANAGER_REQUESTED draft (free). The current version pointer moves to the draft.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: RingItemVersionStatusResponseDto,
      description: 'Draft opened (or returned on an idempotent repeat)',
    }),
    designErrors(
      'DESIGN_EDIT_NOT_ALLOWED; DESIGN_EDIT_QUOTA_USED; DESIGN_IN_REVIEW; DESIGN_DRAFT_OPEN; VERSION_CHANGED:<currentVersionId>',
    ),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Order or ring item'),
  );
}

export function ApiDiscardRingItemDesignDraftDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[V1/V2] Customer discards an unsubmitted revision draft',
      description:
        'The draft becomes DISCARDED, its parent is current again (a WITHDRAWN parent returns to SUBMITTED). Does not use the customer edit. parentVersionId in the response is the version that is current again.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: RingItemVersionStatusResponseDto,
      description: 'Draft discarded',
    }),
    designErrors('DESIGN_DRAFT_NOT_FOUND; VERSION_CHANGED:<currentVersionId>'),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Order or ring item'),
  );
}

export function ApiConfirmRingItemDesignDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[V1/V2] Customer confirms the approved design',
      description:
        'The current MANAGER_APPROVED version is confirmed so the item can enter the Final Quote. Idempotent: a repeat returns changed=false. After confirming the design can no longer be edited.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'ringItemId',
      description: 'Ring Item UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: ConfirmRingItemDesignResponseDto,
      description: 'Design confirmed',
    }),
    designErrors('DESIGN_NOT_APPROVED; VERSION_CHANGED:<currentVersionId>'),
    unauthorized,
    forbidden('Caller does not own this order item'),
    notFound('Order or ring item'),
  );
}

export function ApiCancelOrderDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-005] Customer cancels order',
      description:
        'Cancels order if in cancellable status (AWAITING_P1, PENDING_FINAL_QUOTE, AWAITING_FINAL_CONFIRMATION) and releases inventory allocations. Only for an order without a pending or successful payment; once P1 has succeeded, an order with fingerprint or soundwave rings is cancelled through POST /orders/{orderId}/cancel-requests (Manager approval).',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSuccessResponse({
      type: CancelOrderResponseDto,
      description: 'Order cancelled successfully and allocations released',
    }),
    ApiResponse({
      status: 400,
      description:
        'Order cannot be cancelled in current status (e.g. already manufacturing)',
    }),
    unauthorized,
    forbidden('Caller does not own this order'),
    notFound('Order'),
  );
}
