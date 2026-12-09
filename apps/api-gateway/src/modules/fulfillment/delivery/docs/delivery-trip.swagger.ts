import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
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
    }),
    ApiSuccessResponse({ type: DeliveryTripDto }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'Trip revision, assigned deliveries, payment or route is no longer valid. RESOLVE_INCIDENT with expectedScopeToken returns INCIDENT_SCOPE_CHANGED when the affected packages or QR sessions differ from the preview. PUBLISH also needs the current window email of every stop to be SENT: message DELIVERY_WINDOW_NOT_SENT:<orderId,...> lists the orders still pending or failed.',
    }),
  );
}

export function ApiRecordDeliveryCustody() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-010] Record package custody or report a package exception',
    }),
    ApiSuccessResponse({ type: DeliveryCustodyResultDto, status: 200 }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'The trip, package, seal or custody step changed, or the package was already scanned. STAFF_RECEIVE only records the scan: the package stays READY_FOR_PICKUP until the shipper starts the trip.',
    }),
  );
}

export function ApiActOnOwnDeliveryTrip() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Start an assigned delivery trip, report delay or report an incident',
    }),
    ApiSuccessResponse({ type: DeliveryTripDto, status: 200 }),
    ApiForbiddenResponse(),
    ApiConflictResponse({
      description:
        'The trip changed, or not every package has been scanned (START_TRIP then moves them to picked up together)',
    }),
  );
}

export function ApiVerifyDeliveryRecipient() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-011] Verify the recipient QR for an assigned delivery',
    }),
    ApiSuccessResponse({ type: PickupSessionDto, status: 200 }),
    ApiConflictResponse({
      description: 'The delivery session or QR is no longer valid',
    }),
  );
}

export function ApiCompleteDelivery() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-012] Record full order handover for a verified delivery',
    }),
    ApiSuccessResponse({ type: CompleteDeliveryResultDto, status: 200 }),
    ApiConflictResponse({
      description:
        'The QR verification expired or the order is no longer eligible',
    }),
  );
}

export function ApiReportDeliveryFailed() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-013] Record a failed physical delivery attempt',
    }),
    ApiSuccessResponse({ type: ReportDeliveryFailedResultDto, status: 200 }),
    ApiConflictResponse({
      description:
        'The delivery is outside the current trip or has already ended',
    }),
  );
}

export function ApiPrepareRedelivery() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-014] Approve another delivery after the parcel was returned',
    }),
    ApiSuccessResponse({ type: PrepareRedeliveryResultDto, status: 200 }),
    ApiConflictResponse({
      description:
        'The first failed attempt was not returned or a redelivery already exists',
    }),
  );
}
