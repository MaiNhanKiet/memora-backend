import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { DeliveryCouriersDto } from '../dto/delivery-couriers.dto';
import {
  CompleteDeliveryResultDto,
  DeliveryCustodyResultDto,
  DeliveryTripDto,
  DeliveryTripsDto,
  IncidentResolutionPreviewDto,
  DispatchManifestDto,
  ReportDeliveryFailedResultDto,
  PrepareRedeliveryResultDto,
} from '../dto/delivery-trip.dto';
import { PickupSessionDto } from '../../handover/dto/pickup-handover.dto';

export function ApiListDeliveryTrips() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List delivery trips for up to 31 calendar days',
      description:
        'Each stop carries requeueEligibility: whether REQUEUE_DELIVERY would accept the package, with the operational return and Store receipt of the same trip and whether a new date is required.',
    }),
    ApiSuccessResponse({ type: DeliveryTripsDto }),
    ApiForbiddenResponse(),
  );
}

export function ApiPreviewIncidentResolution() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Preview what RESOLVE_INCIDENT would do: packages returned to the Store, QR sessions revoked and a scopeToken',
      description:
        'Read-only. Uses the same selection as the action. Send scopeToken as expectedScopeToken with RESOLVE_INCIDENT.',
    }),
    ApiSuccessResponse({ type: IncidentResolutionPreviewDto }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({ description: 'Delivery trip or incident not found' }),
    ApiConflictResponse({
      description:
        'The trip is not PUBLISHED or IN_PROGRESS, or the dispatch exception was already cleared',
    }),
  );
}

export function ApiGetDispatchManifest() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Read the stops and ring items of a dispatchable trip for the Store (no customer contact data)',
    }),
    ApiSuccessResponse({ type: DispatchManifestDto }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({ description: 'Delivery trip not found' }),
    ApiConflictResponse({
      description:
        'TRIP_NOT_DISPATCHABLE: the trip is not PUBLISHED or IN_PROGRESS',
    }),
  );
}

export function ApiSetDraftDeliveryTrip() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Create or update the capacity of a draft delivery trip',
    }),
    ApiSuccessResponse({ type: DeliveryTripDto, status: 200 }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'Trip revision, status or capacity no longer permits this update',
    }),
  );
}

export function ApiSetDeliveryTripManifest() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Manage a draft, publication, delivery window, or incident',
      description:
        'PUBLISH (decision 10/12/2026): a trip is published only once the D-1 window-response deadline has passed (20:00 Asia/Ho_Chi_Minh on the day before the trip date), so a customer who answers NOT_AVAILABLE before the deadline always finds the trip still DRAFT and the delivery is taken off it. A trip for today publishes as before. A repeat of a successful PUBLISH with the same requestId returns the published trip. REASSIGN_SHIPPER (DELIVERY_REASSIGN, body shipperId): gives a DRAFT trip, or a PUBLISHED trip before any package left the Store (same rule as CANCEL), to another eligible courier with no other trip that day; stops, windows and customer answers stay, revision +1, and for a PUBLISHED trip both couriers get an in-app notice. 409 when the status, revision or courier does not permit it, when the new courier already has a trip that day, or when a package already left the Store.',
    }),
    ApiSuccessResponse({ type: DeliveryTripDto }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'Trip revision, assigned deliveries, payment or route is no longer valid. RESOLVE_INCIDENT with expectedScopeToken returns INCIDENT_SCOPE_CHANGED when the affected packages or QR sessions differ from the preview. PUBLISH also needs the current window email of every stop to be SENT: message DELIVERY_WINDOW_NOT_SENT:<orderId,...> lists the orders still pending or failed. ' +
        'PUBLISH before the D-1 window-response deadline: message TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE:<deadline ISO 8601>; publish again from that time.',
    }),
  );
}

export function ApiRecordDeliveryCustody() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-010] Record package custody or report a package exception',
      description:
        'Idempotent per requestId: a retry with the same data returns the original response unchanged (including exceptionId, recoveryId and productionExceptionIds).',
    }),
    ApiSuccessResponse({ type: DeliveryCustodyResultDto, status: 200 }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'REQUEST_ID_IN_USE: the requestId was already used with different data. Otherwise the trip, package, seal or custody step changed, or the package was already scanned. STAFF_RECEIVE only records the scan: the package stays READY_FOR_PICKUP until the shipper starts the trip.',
    }),
  );
}

export function ApiActOnOwnDeliveryTrip() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Start an assigned delivery trip, report delay or report an incident',
      description:
        'Idempotent per requestId: a retry with the same data returns the current trip with appliedAt of the original write.',
    }),
    ApiSuccessResponse({ type: DeliveryTripDto, status: 200 }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'REQUEST_ID_IN_USE: the requestId was already used with different data. Otherwise the trip changed, or not every package has been scanned (START_TRIP then moves them to picked up together)',
    }),
  );
}

export function ApiVerifyDeliveryRecipient() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-011] Verify the recipient QR for an assigned delivery',
      description:
        'Idempotent per requestId: a retry with the same data returns the original VERIFIED result (same verifiedAt).',
    }),
    ApiSuccessResponse({ type: PickupSessionDto, status: 200 }),
    ApiConflictResponse({
      description:
        'REQUEST_ID_IN_USE: the requestId was already used with different data. Otherwise the delivery session or QR is no longer valid',
    }),
  );
}

export function ApiCompleteDelivery() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-012] Record full order handover for a verified delivery',
      description:
        'Idempotent per requestId: a retry with the same sessionId, actualRecipientName and actualRecipientRelation returns the same handoverRecordId. Once the delivery has a handover record, a request with a new requestId also returns that record instead of a second one.',
    }),
    ApiSuccessResponse({ type: CompleteDeliveryResultDto, status: 200 }),
    ApiConflictResponse({
      description:
        'REQUEST_ID_IN_USE: the requestId was already used with different data. Otherwise the QR verification expired, the session changed or the order is no longer eligible',
    }),
  );
}

export function ApiReportDeliveryFailed() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-013] Record a failed physical delivery attempt',
      description:
        'Idempotent per requestId: a retry with the same reasonCode and note returns the original result.',
    }),
    ApiSuccessResponse({ type: ReportDeliveryFailedResultDto, status: 200 }),
    ApiConflictResponse({
      description:
        'REQUEST_ID_IN_USE: the requestId was already used with different data. Otherwise the delivery is outside the current trip or has already ended',
    }),
  );
}

export function ApiPrepareRedelivery() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-014] Approve another delivery after the parcel was returned',
      description:
        'Opens the next attempt (attemptNo + 1) for the latest failed attempt once its parcel is back in the Store. ' +
        'B10: the order goes to Store pickup after 2 COUNTED failed attempts. A failure with reason SYSTEM_UNAVAILABLE or PACKAGE_DAMAGED waits for the Manager: ' +
        'confirmMemoraFault true = MEMORA fault, the attempt does not count and the redelivery fee is 0; ' +
        'false = reason rejected, the attempt counts and the fee follows customerAtFault (if that makes the second counted failure, the response has pickupFallback true). ' +
        'QR_NOT_VERIFIED and every other reason always count. Idempotent per requestId (same data returns the same result).',
    }),
    ApiSuccessResponse({ type: PrepareRedeliveryResultDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'Invalid body. MEMORA_FAULT_CONFIRMATION_REQUIRED: the reason is SYSTEM_UNAVAILABLE or PACKAGE_DAMAGED and confirmMemoraFault is missing. ' +
        'MEMORA_FAULT_CUSTOMER_CONFLICT: confirmMemoraFault true with customerAtFault true. ' +
        'MEMORA_FAULT_NOT_APPLICABLE: confirmMemoraFault sent for another failure reason.',
    }),
    ApiConflictResponse({
      description:
        'The latest failed attempt was not returned to the Store, a newer attempt already exists, the order is already going to Store pickup, or the same requestId was used with different data',
    }),
  );
}

export function ApiListDeliveryCouriers() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Couriers for the trip form of one date',
      description:
        'Requires DELIVERY_ASSIGN (the trip creation permission). Lists ACTIVE accounts holding the DELIVERY_STAFF role (at most 100), with eligible (same check as trip creation) and hasTripOnDate (one non-cancelled trip per courier per day). No email or phone.',
    }),
    ApiSuccessResponse({ type: DeliveryCouriersDto }),
    ApiForbiddenResponse(),
  );
}
