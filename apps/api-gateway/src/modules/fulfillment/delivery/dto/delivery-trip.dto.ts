import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ArrayMaxSize,
  ValidateNested,
  ValidateIf,
  Max,
  MaxLength,
  MinLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { DeliveryWindowResponseDto } from '../../appointments/dto/pickup-appointment.dto';
import {
  DELIVERY_CUSTODY_ACTIONS,
  DELIVERY_FAILURE_REASONS,
  DELIVERY_DISPATCH_ISSUES,
  MANAGED_DELIVERY_TRIP_ACTIONS,
  DELIVERY_PACKAGE_CONDITIONS,
  SHIPPER_TRIP_ACTIONS,
  REQUEUE_INELIGIBLE_REASONS,
  UNPLANNED_DELIVERY_REASONS,
  SHIPPER_ELIGIBILITY_REASONS,
  SHIPPER_ELIGIBILITY_STATES,
  DELIVERY_INCIDENT_STATUSES,
  DELIVERY_INCIDENT_NEXT_ACTIONS,
  type ActOnOwnDeliveryTripRequest,
  type RecordDeliveryCustodyRequest,
  type ReportDeliveryFailedRequest,
} from '@app/contracts';

const MANIFEST_ACTIONS = [
  'SET_MANIFEST',
  'PUBLISH',
  'CLOSE',
  'CANCEL',
  'REASSIGN_SHIPPER',
  ...MANAGED_DELIVERY_TRIP_ACTIONS,
] as const;

const DATE_PATTERN = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export class ListDeliveryTripsQueryDto {
  @ApiProperty({ format: 'date' })
  @Matches(DATE_PATTERN)
  @IsISO8601({ strict: true })
  from!: string;

  @ApiProperty({ format: 'date' })
  @Matches(DATE_PATTERN)
  @IsISO8601({ strict: true })
  to!: string;

  @ApiPropertyOptional({
    description:
      'Planning map (2026-12-11): add stop locations, road routes of open trips and the Store. The range must then be at most 7 days. With DELIVERY_ASSIGN, CLOSED trips dated within the last 30 days also get their map; CANCELLED trips never do.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' || value === '1' || value === true
      ? true
      : value === 'false' || value === '0'
        ? false
        : value,
  )
  @IsBoolean()
  map?: boolean;
}

export class SetDraftDeliveryTripDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ format: 'date' })
  @Matches(DATE_PATTERN)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  shipperId!: string;

  @ApiProperty({ minimum: 2, maximum: 5, example: 4 })
  @IsInt()
  @Min(2)
  @Max(5)
  capacity!: number;

  @ApiPropertyOptional({
    minimum: 1,
    description: 'Current revision when updating a draft',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRevision?: number;
}

export class RequeueEligibilityDto {
  @ApiProperty({
    description:
      'Whether REQUEUE_DELIVERY would accept this package now (same rules as the action)',
  })
  eligible!: boolean;

  @ApiPropertyOptional({
    enum: REQUEUE_INELIGIBLE_REASONS,
    description: 'Stable code, present only when not eligible',
  })
  reason?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'DELIVERY_OPERATIONAL_RETURN of this package in this trip',
  })
  operationalReturnAt?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'STORE_RETURN_RECEIVE of this package in this trip',
  })
  storeReceivedAt?: string;

  @ApiProperty({
    description:
      'True when same-day requeue is no longer possible and the action needs chooseNewDate=true',
  })
  requiresNewDate!: boolean;
}

export class DeliveryReturnReceiptDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Id of the Store return receipt (STORE_RETURN_RECEIVE)',
  })
  receiptId!: string;

  @ApiProperty({ format: 'date-time' })
  receivedAt!: string;
}

/** SHIP-MAP: a pinned point. */
export class GeoPointDto {
  @ApiProperty({ example: 10.7736 })
  latitude!: number;

  @ApiProperty({ example: 106.7005 })
  longitude!: number;
}

/** SHIP-MAP: the single Store trips start from and return to. */
export class ShipperStoreDto {
  @ApiProperty({ example: 'MEMORA Store' })
  name!: string;

  @ApiProperty({ example: '7 Đ. D1, Tăng Nhơn Phú, TP.HCM' })
  address!: string;

  @ApiPropertyOptional({
    example: '0900000000',
    description: 'Absent when not configured: hide the call button',
  })
  phone?: string;

  @ApiProperty({ example: 10.8412 })
  latitude!: number;

  @ApiProperty({ example: 106.8099 })
  longitude!: number;
}

/** SHIP-MAP: OSRM road route Store -> stops by sequence -> Store. */
export class TripRouteGeometryDto {
  @ApiProperty({
    description:
      'Google encoded polyline, precision 5 (decode with any polyline library)',
  })
  polyline!: string;

  @ApiProperty({ example: 43300 })
  distanceMeters!: number;

  @ApiProperty({ example: 2880 })
  durationSeconds!: number;

  @ApiProperty({
    description:
      'DEL-BE-06: false when some current stop has no pinned point; the route then skips that stop and is not the whole trip.',
  })
  complete!: boolean;

  @ApiProperty({
    example: 0,
    description: 'DEL-BE-06: current stops the route does not pass through',
  })
  missingStopCount!: number;
}

/** D-GAP-01: whether a shipper action is allowed right now, with every blocking reason. */
export class ShipperEligibilityDto {
  @ApiProperty({
    enum: SHIPPER_ELIGIBILITY_STATES,
    description:
      'UNKNOWN only for verifyEligibility / completeEligibility: Commerce could not be read. Never treat UNKNOWN as ALLOWED.',
  })
  state!: (typeof SHIPPER_ELIGIBILITY_STATES)[number];

  @ApiProperty({
    enum: SHIPPER_ELIGIBILITY_REASONS,
    isArray: true,
    description:
      'Empty when ALLOWED. Handover (DEL-BE-01): TRIP_NOT_IN_PROGRESS, NOT_OUT_FOR_DELIVERY, ALREADY_HANDED_OVER, APPOINTMENT_NOT_VALID (the booking is no longer SCHEDULED for this date), REDELIVERY_FEE_UNPAID, QR_SESSION_UNAVAILABLE (no QR session: the customer must get one), QR_SESSION_EXPIRED (the customer must reissue the QR), QR_ALREADY_VERIFIED (verify only: continue to COMPLETE), QR_VERIFICATION_REQUIRED (complete only: scan first), QR_VERIFICATION_EXPIRED (verified more than 15 minutes ago: the customer must reissue), ORDER_NOT_READY (order not confirmed, paid and invoiced), ORDER_STATUS_UNKNOWN (Commerce could not be read). Pickup: NOT_RELEASED: the Store has not released the package yet (delivery ASSIGNED). DELIVERY_NOT_READY: delivery in another status. ALREADY_RECEIVED: the shipper already received it on this trip. DISPATCH_EXCEPTION_OPEN / HANDOVER_RECOVERY_OPEN: an open dispatch or handover-damage exception. NOT_TRIP_DATE: today (Vietnam) is not the trip date. EMPTY_MANIFEST: no current stop. PACKAGES_NOT_RECEIVED: some package not received yet.',
  })
  reasons!: string[];
}

export class DeliveryTripStopDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty()
  sequence!: number;

  @ApiProperty()
  packageCode!: string;

  @ApiProperty()
  sealCode!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  windowStart?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  windowEnd?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  estimatedArrivalAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  etaUpdatedAt?: string;

  @ApiPropertyOptional({ enum: ['PENDING', 'SENT', 'FAILED'] })
  windowEmailStatus?: string;

  @ApiPropertyOptional({
    type: DeliveryWindowResponseDto,
    description:
      'Latest customer answer to the D-1 window. Absent means no answer, which counts as agreement.',
  })
  windowResponse?: DeliveryWindowResponseDto;

  @ApiPropertyOptional({
    type: RequeueEligibilityDto,
    description: 'Staff trip read only; absent for the shipper',
  })
  requeueEligibility?: RequeueEligibilityDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  orderId?: string;

  @ApiPropertyOptional({
    description:
      'Delivery attempt number; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  attemptNo?: number;

  @ApiPropertyOptional({
    description:
      'Delivery status, including DELIVERED and RETURNED_TO_STORE; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  status?: string;

  @ApiPropertyOptional({
    description:
      'The shipper scanned this package (STAFF_RECEIVE) on this trip; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  scanned?: boolean;

  @ApiPropertyOptional({
    description:
      'The current delivery QR session is VERIFIED; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  sessionVerified?: boolean;

  @ApiPropertyOptional({
    description:
      'The delivery has a handover record; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  hasHandoverRecord?: boolean;

  @ApiPropertyOptional({
    type: DeliveryReturnReceiptDto,
    description:
      'The Store received this package back (STORE_RETURN_RECEIVE) on this trip; shipper read (GET /fulfillment/deliveries/assigned) only',
  })
  returnReceipt?: DeliveryReturnReceiptDto;

  @ApiPropertyOptional({
    type: GeoPointDto,
    nullable: true,
    description:
      'Shipper dashboard only: the point the customer pinned. Null once the trip is CLOSED, or when the delivery has no pinned point.',
  })
  location?: GeoPointDto | null;

  @ApiPropertyOptional({
    type: ShipperEligibilityDto,
    nullable: true,
    description:
      'D-GAP-01, shipper read only: may the shipper receive this package from the Store now (STAFF_RECEIVE). Present while the trip is PUBLISHED; null otherwise. A hint only: the write checks again.',
  })
  pickupEligibility?: ShipperEligibilityDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'ORD-1731580000000-ABCD',
    description:
      'D-GAP-02, shipper read only: business order number for display. Null when Commerce cannot answer; use orderId as the key.',
  })
  orderNo?: string | null;
}

export class DeliveryTripReconciliationDto {
  @ApiProperty({
    description:
      'Current stops whose delivery is DELIVERED with a handover record',
  })
  deliveredCount!: number;

  @ApiProperty({
    description:
      'Current stops whose delivery is RETURNED_TO_STORE with a Store receipt bound to this trip',
  })
  returnedReceivedCount!: number;

  @ApiProperty({ description: 'Current stops that are neither' })
  pendingCount!: number;

  @ApiProperty({
    description:
      'The trip is PUBLISHED or IN_PROGRESS, has stops and none is pending: the Store can close it. The shipper never closes a trip.',
  })
  closeReady!: boolean;
}

export class DeliveryPreviewStopDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty()
  sequence!: number;
  @ApiProperty({ format: 'date-time' })
  estimatedArrivalAt!: string;
}

export class UnplannedDeliveryOrderDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty({ enum: UNPLANNED_DELIVERY_REASONS })
  reason!: string;
}

export class DeliveryTripPreviewDto {
  @ApiProperty({ enum: ['AVAILABLE', 'UNAVAILABLE'] })
  status!: string;
  @ApiProperty({ type: [DeliveryPreviewStopDto] })
  stops!: DeliveryPreviewStopDto[];
  @ApiProperty({
    type: [String],
    description: 'Same orders as `unplanned`; kept for compatibility',
  })
  unplannedOrderIds!: string[];
  @ApiProperty({
    type: [UnplannedDeliveryOrderDto],
    description:
      'Orders left out of the preview with the reason: CAPACITY, TIME_WINDOW, NO_ROUTE or MISSING_PIN',
  })
  unplanned!: UnplannedDeliveryOrderDto[];
  @ApiProperty({ format: 'date-time' })
  computedAt!: string;
}

export class DeliveryTripIncidentDto {
  @ApiProperty({ format: 'uuid' })
  incidentId!: string;

  @ApiProperty()
  type!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  deliveryId?: string;

  @ApiPropertyOptional()
  reason?: string;

  @ApiProperty({ format: 'date-time' })
  reportedAt!: string;

  @ApiPropertyOptional()
  evidenceUrl?: string;

  @ApiPropertyOptional({ enum: DELIVERY_DISPATCH_ISSUES })
  issueCode?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  recoveryId?: string;

  @ApiPropertyOptional({ type: [String] })
  productionExceptionIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  ringItemIds?: string[];

  @ApiPropertyOptional({
    enum: DELIVERY_INCIDENT_STATUSES,
    description:
      'DEL-BE-02. OPEN: no decision yet. RETURN_DECIDED: the Manager sent the affected packages back to the Store (operational return, not a failed attempt). RETURNED: the Store received every affected package back on this trip. CLEARED: a dispatch exception processed without a return.',
  })
  status?: string;

  @ApiPropertyOptional({
    enum: DELIVERY_INCIDENT_NEXT_ACTIONS,
    description:
      'DEL-BE-02: what the shipper must do now. WAIT_FOR_OPERATIONS: an open dispatch exception blocks the package. RETURN_TO_STORE: bring pendingReturnDeliveryIds back. Absent when nothing is asked (an open REPORT_INCIDENT gives no instruction).',
  })
  nextAction?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  decidedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  resolvedAt?: string;

  @ApiPropertyOptional({ type: [String] })
  affectedDeliveryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  pendingReturnDeliveryIds?: string[];
}

export class DeliveryTripDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ format: 'uuid' })
  shipperId!: string;

  @ApiProperty()
  capacity!: number;

  @ApiProperty({
    enum: ['DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED'],
  })
  status!: string;

  @ApiProperty()
  revision!: number;

  @ApiProperty({ type: [DeliveryTripStopDto] })
  stops!: DeliveryTripStopDto[];
  @ApiPropertyOptional({ type: DeliveryTripPreviewDto })
  preview?: DeliveryTripPreviewDto;

  @ApiPropertyOptional({ type: [DeliveryTripIncidentDto] })
  incidents?: DeliveryTripIncidentDto[];

  @ApiPropertyOptional({
    type: TripRouteGeometryDto,
    nullable: true,
    description:
      'Shipper dashboard, and the Manager trip list with map=true: road route of an open trip (DRAFT with stops, PUBLISHED, IN_PROGRESS) through its stops in sequence, from and back to the Store. Null when routing cannot answer or no stop has a point.',
  })
  routeGeometry?: TripRouteGeometryDto | null;

  @ApiPropertyOptional({
    type: ShipperEligibilityDto,
    nullable: true,
    description:
      'D-GAP-01, shipper dashboard only: may the shipper start this trip now (START_TRIP). Present while the trip is PUBLISHED; null otherwise. A hint only: the write checks again.',
  })
  startTripEligibility?: ShipperEligibilityDto | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'DEL-BE-04, shipper dashboard only: the trip date at the configured departure time (ROUTE_DEPARTURE_TIME, Vietnam time). Planned, not actual: see startedAt. Null when the setting cannot be read.',
  })
  plannedDepartureAt?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'When the trip was published. Null (shipper read) or absent until then.',
  })
  publishedAt?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'When the shipper started the trip. Null (shipper read) or absent until then.',
  })
  startedAt?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'When the trip was closed. Null (shipper read) or absent until then.',
  })
  closedAt?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'POST /fulfillment/delivery-trips/{tripId}/actions only: when this requestId was first applied. A retry with the same requestId and data returns the current trip with the original appliedAt.',
  })
  appliedAt?: string;

  @ApiPropertyOptional({
    description:
      'Shipper reads only: a PUBLISHED or IN_PROGRESS trip dated before today (Vietnam). Listed so the shipper can bring packages back to the Store; START_TRIP still only works on the trip date.',
  })
  overdue?: boolean;

  @ApiPropertyOptional({
    type: DeliveryTripReconciliationDto,
    description:
      'Shipper read (GET /fulfillment/deliveries/assigned) only. Counts over the current stops (removed stops excluded), the same rule the Store close applies.',
  })
  reconciliation?: DeliveryTripReconciliationDto;
}

export class DispatchManifestRingItemDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ description: 'Position of the ring in the order, from 1' })
  itemNo!: number;

  @ApiPropertyOptional()
  templateName?: string;

  @ApiPropertyOptional()
  materialName?: string;

  @ApiPropertyOptional({ description: 'Target ring size' })
  targetSize?: number;
}

export class DispatchManifestStopDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty()
  sequence!: number;

  @ApiProperty()
  packageCode!: string;

  @ApiProperty()
  sealCode!: string;

  @ApiProperty({ description: 'Delivery status' })
  status!: string;

  @ApiProperty({
    type: [DispatchManifestRingItemDto],
    description:
      'The ring items a RING_MISSING or RING_DAMAGED dispatch exception may name',
  })
  ringItems!: DispatchManifestRingItemDto[];
}

export class DispatchManifestDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({ enum: ['PUBLISHED', 'IN_PROGRESS'] })
  status!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ type: [DispatchManifestStopDto], description: 'In sequence' })
  stops!: DispatchManifestStopDto[];
}

export class IncidentResolutionDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ description: 'Current delivery status' })
  status!: string;

  @ApiProperty({
    enum: ['RETURN_TO_STORE'],
    description: 'What RESOLVE_INCIDENT does to the package',
  })
  action!: string;
}

export class IncidentResolutionQrSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ description: 'Current session status' })
  status!: string;
}

export class IncidentResolutionPreviewDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({ format: 'uuid' })
  incidentId!: string;

  @ApiProperty({ type: [IncidentResolutionDeliveryDto] })
  deliveries!: IncidentResolutionDeliveryDto[];

  @ApiProperty({
    type: [IncidentResolutionQrSessionDto],
    description: 'Handover QR sessions RESOLVE_INCIDENT would revoke',
  })
  revokedQrSessions!: IncidentResolutionQrSessionDto[];

  @ApiProperty({
    description:
      'Send as expectedScopeToken with RESOLVE_INCIDENT; 409 INCIDENT_SCOPE_CHANGED when the scope changed since',
  })
  scopeToken!: string;
}

export class DeliveryTripsDto {
  @ApiProperty({ type: [DeliveryTripDto] })
  trips!: DeliveryTripDto[];

  @ApiPropertyOptional({
    type: ShipperStoreDto,
    description: 'map=true only; absent when the Store is not configured',
  })
  store?: ShipperStoreDto;
}

export class DeliveryManifestStopDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  deliveryId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  packageCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  sealCode?: string;
}

export class DeliveryManifestActionDto {
  @ApiProperty({ enum: MANIFEST_ACTIONS })
  @IsIn(MANIFEST_ACTIONS)
  action!: (typeof MANIFEST_ACTIONS)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  deliveryId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'REASSIGN_SHIPPER only: the new courier (courierId from GET /admin/fulfillment/couriers)',
  })
  @IsOptional()
  @IsUUID()
  shipperId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  incidentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  chooseNewDate?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    description:
      'RESOLVE_INCIDENT only: scopeToken from the resolution preview. 409 INCIDENT_SCOPE_CHANGED when the affected packages or QR sessions changed since.',
    pattern: '^[a-f0-9]{64}$',
  })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  expectedScopeToken?: string;

  @ApiPropertyOptional({
    description:
      'Build the draft manifest using available paid deliveries and OSRM',
  })
  @IsOptional()
  @IsBoolean()
  automatic?: boolean;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiPropertyOptional({
    type: [DeliveryManifestStopDto],
    maxItems: 5,
    description: 'Required for SET_MANIFEST',
  })
  @ValidateIf(
    (dto: DeliveryManifestActionDto, value: unknown) =>
      (dto.action === 'SET_MANIFEST' && !dto.automatic) || value !== undefined,
  )
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => DeliveryManifestStopDto)
  stops?: DeliveryManifestStopDto[];
}

export class OwnDeliveryTripActionDto {
  @ApiProperty({ enum: SHIPPER_TRIP_ACTIONS })
  @IsIn(SHIPPER_TRIP_ACTIONS)
  action!: ActOnOwnDeliveryTripRequest['action'];

  @ApiPropertyOptional({ minimum: 1, maximum: 360 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(360)
  delayMinutes?: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class DeliveryCustodyDto {
  @ApiProperty({ enum: DELIVERY_CUSTODY_ACTIONS })
  @IsIn(DELIVERY_CUSTODY_ACTIONS)
  action!: RecordDeliveryCustodyRequest['action'];

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  expectedRevision!: number;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  packageCode!: string;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  sealCode!: string;

  @ApiProperty({ enum: DELIVERY_PACKAGE_CONDITIONS })
  @IsIn(DELIVERY_PACKAGE_CONDITIONS)
  condition!: RecordDeliveryCustodyRequest['condition'];

  @ApiPropertyOptional({ enum: DELIVERY_DISPATCH_ISSUES })
  @IsOptional()
  @IsIn(DELIVERY_DISPATCH_ISSUES)
  issueCode?: RecordDeliveryCustodyRequest['issueCode'];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 2 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? [value] : value,
  )
  @IsUUID(undefined, { each: true })
  ringItemIds?: string[];
}

export class DeliveryCustodyResultDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({
    enum: [
      'READY_FOR_PICKUP',
      'PICKED_UP',
      'RETURNED_TO_STORE',
      'DISPATCH_EXCEPTION_RECORDED',
    ],
  })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  recordedAt!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  exceptionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  recoveryId?: string;

  @ApiPropertyOptional({ type: [String] })
  productionExceptionIds?: string[];
}

export class VerifyDeliveryRecipientDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ description: 'One-time code read from the recipient QR' })
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  qrCode!: string;
}

export class CompleteDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sessionId!: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Who actually received the ring, when not the named recipient',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actualRecipientName?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Relation of the actual recipient to the customer',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actualRecipientRelation?: string;
}

export class CompleteDeliveryResultDto {
  @ApiProperty({ format: 'uuid' })
  handoverRecordId!: string;

  @ApiProperty()
  orderStatus!: string;

  @ApiProperty()
  benefitActivationStatus!: string;
}

export class ReportDeliveryFailedDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ enum: DELIVERY_FAILURE_REASONS })
  @IsIn(DELIVERY_FAILURE_REASONS)
  reasonCode!: ReportDeliveryFailedRequest['reasonCode'];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReportDeliveryFailedResultDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ enum: ['DELIVERY_FAILED'] })
  status!: string;

  @ApiProperty()
  attemptNo!: number;
}

export class PrepareRedeliveryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;
  @ApiProperty()
  @IsBoolean()
  customerAtFault!: boolean;
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
  @ApiPropertyOptional({
    description:
      'B10. Required when the failed attempt reason is SYSTEM_UNAVAILABLE or PACKAGE_DAMAGED (MEMORA fault), and must be omitted for any other reason. ' +
      'true: the Manager confirms the MEMORA fault, the failed attempt does not count toward the 2-attempt limit and the redelivery is free (customerAtFault must be false). ' +
      'false: the Manager rejects the shipper reason, the attempt counts and the fee follows customerAtFault. The decision and the Manager are recorded.',
  })
  @IsOptional()
  @IsBoolean()
  confirmMemoraFault?: boolean;
}

export class PrepareRedeliveryResultDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;
  @ApiProperty()
  status!: string;
  @ApiProperty({
    example: 2,
    description:
      'Sequence number of the delivery attempt (2 or later for a redelivery).',
  })
  attemptNo!: number;
  @ApiProperty({ example: 30000 })
  amountDue!: number;
  @ApiPropertyOptional({
    description:
      'B10: true when confirmMemoraFault false made this the second counted failed attempt. No redelivery is opened, the order goes to Store pickup, and deliveryId/attemptNo are the returned attempt (amountDue 0).',
  })
  pickupFallback?: boolean;
}
