import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AssignedDeliveriesDto,
  DeliveryAssignmentDto,
  DeliverySummaryDto,
  OwnDeliveryDetailDto,
  OwnDeliveryHistoryTripDto,
} from '../dto/delivery.dto';

function ApiDeliveryErrors() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiResponse({ status: 400, description: 'Invalid request' }),
    ApiResponse({ status: 401, description: 'Authentication required' }),
    ApiResponse({
      status: 403,
      description: 'The permission does not allow this action',
    }),
    ApiResponse({
      status: 503,
      description: 'A required service is temporarily unavailable',
    }),
  );
}

export function ApiCreateDelivery() {
  return applyDecorators(
    ApiOperation({
      summary: '[FULFI-006] Create the first delivery task for an order',
    }),
    ApiSuccessResponse({ type: DeliverySummaryDto, status: 201 }),
    ApiResponse({ status: 404, description: 'Order not found' }),
    ApiResponse({
      status: 409,
      description:
        'Order conditions are unmet or a conflicting task already exists',
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiListDeliveries() {
  return applyDecorators(
    ApiOperation({
      summary: '[FULFI-007] List sale delivery tasks for a manager',
    }),
    ApiSuccessResponse({
      type: DeliverySummaryDto,
      isArray: true,
      paginated: true,
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiAssignDelivery() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[FULFI-008] Assign the first delivery task to an eligible delivery staff member',
    }),
    ApiParam({
      name: 'deliveryId',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiSuccessResponse({ type: DeliveryAssignmentDto }),
    ApiResponse({ status: 404, description: 'Delivery task not found' }),
    ApiResponse({
      status: 409,
      description: 'The assignee or delivery task is ineligible',
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiGetOwnDelivery() {
  return applyDecorators(
    ApiOperation({
      summary:
        'Read one delivery assigned to the signed-in shipper, with what their own writes left on it',
      description:
        'For recovery after a lost response: `appliedRequests` lists the own requests of the shipper already applied to this delivery and its trip (action, requestId, appliedAt), oldest first. `custody` is the scan of the shipper (and dispatch exception) on the current trip, `handoverSession` the current delivery QR session (EXPIRED once a CREATED session passed expiresAt; a VERIFIED session is valid for 15 minutes from verifiedAt, see verificationExpiresAt and canComplete), `handover` the handover record and `failure` the failed attempt. Also: `previousAttempt` / `nextDeliveryId` (redelivery chain), `appointment`, `redeliveryFee` (FREE, PAID or UNPAID, never the amount), `returnReceipt` (Store receipt on the current trip), `rings` of the package (no price or engraving) and `fulfillmentModeChange` with `fulfillmentModeChangeStatus` (UNKNOWN when Commerce could not be read; ring materialName and size are then absent too). Once the trip is CLOSED, `delivery.piiHidden` is true: recipient, address and the actual recipient name are null, `delivery.area` keeps ward, district and city. Absent sections are null. Only the shipper the delivery is currently assigned to can read it.',
    }),
    ApiParam({
      name: 'deliveryId',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiSuccessResponse({ type: OwnDeliveryDetailDto }),
    ApiResponse({
      status: 404,
      description:
        'Delivery not found, or not assigned to the signed-in shipper (the response does not reveal which)',
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiListOwnDeliveryHistory() {
  return applyDecorators(
    ApiOperation({
      summary:
        "Read the signed-in shipper's own trips of the last 30 days (read only)",
      description:
        'Trips of the shipper dated from `from` to `to` (Vietnam dates, default the last 30 days up to today), newest first, paginated by trip: PUBLISHED, IN_PROGRESS, CLOSED, and CANCELLED when the trip had been published. Each stop carries its attempt, package code, current status and failure reason, the Store return receipt bound to that trip, and only ward, district and city; never recipient name, phone or detailed address. A stop removed after publication (requeued after close or trip cancelled) is listed with `removed: true` and no status. 400 when `from` is earlier than today - 30 days, `to` is later than today or `from` is after `to`.',
    }),
    ApiSuccessResponse({
      type: OwnDeliveryHistoryTripDto,
      isArray: true,
      paginated: true,
    }),
    ApiDeliveryErrors(),
  );
}

export function ApiListAssignedDeliveries() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[FULFI-009] List delivery tasks assigned to the signed-in staff member',
      description:
        'Returns the open `deliveries` and own `trips` (PUBLISHED, IN_PROGRESS, CLOSED; never DRAFT) read from one database snapshot (`asOf`). `trips` covers today to today + 6 days (Vietnam) plus every earlier own trip still PUBLISHED or IN_PROGRESS, flagged `overdue: true` (read only: bring the packages back to the Store; START_TRIP still only works on the trip date). Trip stops carry orderId, attemptNo and status, including delivered and returned stops, the progress flags scanned, sessionVerified and hasHandoverRecord, and `returnReceipt` once the Store received the package back on that trip (details: GET /fulfillment/deliveries/{deliveryId}); join them to `deliveries` by deliveryId. Each trip carries `reconciliation` (deliveredCount, returnedReceivedCount, pendingCount, closeReady) over its current stops. No customer contact data is ever in `trips`. Query `status` filters `deliveries` only; see its default.',
    }),
    ApiSuccessResponse({ type: AssignedDeliveriesDto }),
    ApiDeliveryErrors(),
  );
}
