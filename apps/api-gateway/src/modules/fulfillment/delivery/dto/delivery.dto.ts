import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DELIVERY_LIST_STATUSES,
  DELIVERY_PACKAGE_CONDITIONS,
  DELIVERY_DISPATCH_ISSUES,
  OWN_DELIVERY_TIMELINE_ACTORS,
  OWN_DELIVERY_TIMELINE_TYPES,
  DISPATCH_EXCEPTION_STATUSES,
  OWN_DELIVERY_CUSTODY_EVENT_TYPES,
  DELIVERY_FAILURE_REASONS,
  DELIVERY_PICKUP_FALLBACK_REASONS,
  FULFILLMENT_MODE_CHANGE_STATUSES,
  OWN_DELIVERY_APPLIED_ACTIONS,
  OWN_DELIVERY_REDELIVERY_FEES,
  OWN_DELIVERY_SESSION_STATUSES,
  type DeliveryListStatus,
} from '@app/contracts';
import {
  DeliveryReturnReceiptDto,
  DeliveryTripDto,
  GeoPointDto,
  ShipperEligibilityDto,
  ShipperStoreDto,
} from './delivery-trip.dto';
import { DeliveryWindowResponseDto } from '../../appointments/dto/pickup-appointment.dto';

export class DeliveryWindowDto {
  @ApiProperty({ example: '2026-12-01' })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiProperty({ example: '09:00', description: 'Local time in Vietnam' })
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  startTime!: string;

  @ApiProperty({ example: '12:00', description: 'Local time in Vietnam' })
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  endTime!: string;
}

export class DeliveryRecipientDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone!: string;
}

export class DeliveryAddressDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  street!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ward?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  district?: string;
}

export class CreateDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiPropertyOptional({ type: DeliveryWindowDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryWindowDto)
  window?: DeliveryWindowDto;

  @ApiPropertyOptional({
    type: DeliveryRecipientDto,
    description: 'Optional check against the confirmed order recipient',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryRecipientDto)
  recipient?: DeliveryRecipientDto;

  @ApiPropertyOptional({
    type: DeliveryAddressDto,
    description: 'Optional check against the confirmed order address',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryAddressDto)
  address?: DeliveryAddressDto;
}

export class ListDeliveriesQueryDto {
  @ApiPropertyOptional({
    enum: DELIVERY_LIST_STATUSES,
    description:
      'Default (omitted): CREATED and ASSIGNED only. DELIVERY_FAILED, RETURN_TO_STORE and RETURNED_TO_STORE list failed and returned deliveries.',
  })
  @IsOptional()
  @IsIn([...DELIVERY_LIST_STATUSES])
  status?: DeliveryListStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assignee?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AssignDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  staffId!: string;
}

export class ListAssignedDeliveriesQueryDto {
  /** Omitted (default) = every open delivery of the shipper; ASSIGNED narrows to ASSIGNED only. */
  @ApiPropertyOptional({
    enum: ['ASSIGNED'],
    description:
      'Filters `deliveries` only; `trips` is not filtered. Default (omitted): every open delivery of the shipper, i.e. ASSIGNED (on no trip yet or on a non-DRAFT trip) plus READY_FOR_PICKUP, PICKED_UP, OUT_FOR_DELIVERY, DELIVERY_FAILED and RETURN_TO_STORE while its trip is PUBLISHED or IN_PROGRESS. ASSIGNED: those ASSIGNED deliveries only. A delivery on a DRAFT trip is never listed. DELIVERED, RETURNED_TO_STORE and claim deliveries are never listed here; read them from the trip stops.',
  })
  @IsOptional()
  @IsIn(['ASSIGNED'])
  status?: 'ASSIGNED';
}

export class DeliveryWindowNoticeDto {
  @ApiProperty({ enum: ['PENDING', 'SENT', 'FAILED'] })
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  sentAt?: string;
}

export class DeliverySummaryDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty({ enum: DELIVERY_LIST_STATUSES })
  status!: DeliveryListStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  staffId?: string;

  @ApiPropertyOptional({ type: DeliveryWindowDto })
  window?: DeliveryWindowDto;

  @ApiPropertyOptional({ format: 'date-time' })
  failedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  returnedAt?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Reference of the Store return receipt, when present',
  })
  returnReceiptId?: string;

  @ApiPropertyOptional({
    type: DeliveryWindowNoticeDto,
    description:
      'D-1 window notice of the current delivery appointment. Absent when no notice was queued yet.',
  })
  windowNotice?: DeliveryWindowNoticeDto;

  @ApiPropertyOptional({
    type: DeliveryWindowResponseDto,
    description:
      'Latest customer answer to the window of the current appointment. Absent means no answer.',
  })
  windowResponse?: DeliveryWindowResponseDto;

  @ApiPropertyOptional({
    description:
      'True when a window notice was sent for an earlier appointment and the current appointment has no sent notice yet (the schedule changed after the notice).',
  })
  rescheduledAfterNotice?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      "The order's current SCHEDULED home-delivery booking. Send it as expectedAppointmentId of POST /admin/fulfillment/orders/{orderId}/delivery-unschedule. Absent when the order has no valid booking.",
  })
  appointmentId?: string;

  @ApiPropertyOptional({
    example: 'SYSTEM_UNAVAILABLE',
    description: 'Reason the shipper recorded when this attempt failed',
  })
  failureReason?: string;

  @ApiPropertyOptional({
    description:
      'B10: whether this attempt counts toward the 2 failed-attempt limit when it failed. False only after the Manager confirmed a MEMORA fault (SYSTEM_UNAVAILABLE, PACKAGE_DAMAGED).',
  })
  attemptCounted?: boolean;

  @ApiPropertyOptional({
    description:
      'B10: the Manager confirmed or rejected the MEMORA-fault reason of this failed attempt',
  })
  faultReviewed?: boolean;

  @ApiPropertyOptional({
    description:
      'B10: the attempt failed (DELIVERY_FAILED, RETURN_TO_STORE or RETURNED_TO_STORE) with a MEMORA-fault reason the Manager has not reviewed yet; opening its redelivery needs confirmMemoraFault.',
  })
  requiresMemoraFaultConfirmation?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'ORD-1731580000000-ABCD',
    description:
      'D-GAP-02, shipper read (GET /fulfillment/deliveries/assigned) only: business order number for display. Null when Commerce cannot answer.',
  })
  orderNo?: string | null;
}

export class DeliveryAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  staffId!: string;

  @ApiProperty({ format: 'date-time' })
  assignedAt!: string;

  @ApiProperty({ enum: ['ASSIGNED'] })
  status!: 'ASSIGNED';
}

export class AssignedDeliveryDto {
  @ApiProperty({ type: DeliverySummaryDto })
  summary!: DeliverySummaryDto;

  @ApiProperty({ type: DeliveryRecipientDto })
  recipient!: DeliveryRecipientDto;

  @ApiProperty({ type: DeliveryAddressDto })
  address!: DeliveryAddressDto;
}

export class AssignedDeliveriesDto {
  @ApiProperty({ type: [AssignedDeliveryDto] })
  deliveries!: AssignedDeliveryDto[];

  @ApiProperty({
    type: [DeliveryTripDto],
    description:
      'Own trips from today to today + 6 days (Vietnam time): PUBLISHED, IN_PROGRESS and CLOSED only, never DRAFT or CANCELLED. Plus every earlier-dated own trip still PUBLISHED or IN_PROGRESS, flagged overdue: true (to bring packages back to the Store; START_TRIP still only works on the trip date). Each trip carries reconciliation {deliveredCount, returnedReceivedCount, pendingCount, closeReady}. Each stop carries orderId, attemptNo and status of its delivery, including DELIVERED and RETURNED_TO_STORE stops; join stops to `deliveries` by deliveryId. publishedAt, startedAt and closedAt are always present (null until that step).',
  })
  trips!: DeliveryTripDto[];

  @ApiProperty({
    format: 'date-time',
    description:
      'Time of the single database snapshot both `deliveries` and `trips` were read from',
  })
  asOf!: string;

  @ApiProperty({
    type: ShipperStoreDto,
    nullable: true,
    description:
      'The Store; null when its name, address or coordinates are not configured.',
  })
  store!: ShipperStoreDto | null;
}

export class OwnDeliveryAreaDto {
  @ApiPropertyOptional()
  city?: string;

  @ApiPropertyOptional()
  ward?: string;

  @ApiPropertyOptional()
  district?: string;
}

export class OwnDeliveryStopDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty({
    description:
      'Delivery status, including DELIVERED, DELIVERY_FAILED and RETURNED_TO_STORE',
  })
  status!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Absent while the delivery is on no trip yet',
  })
  tripId?: string;

  @ApiPropertyOptional({ description: 'Stop sequence on the trip, from 1' })
  stopSequence?: number;

  @ApiPropertyOptional({ type: DeliveryWindowDto })
  window?: DeliveryWindowDto;

  @ApiProperty({
    type: DeliveryRecipientDto,
    nullable: true,
    description: 'Null once piiHidden is true',
  })
  recipient!: DeliveryRecipientDto | null;

  @ApiProperty({
    type: DeliveryAddressDto,
    nullable: true,
    description: 'Null once piiHidden is true',
  })
  address!: DeliveryAddressDto | null;

  @ApiProperty({
    type: OwnDeliveryAreaDto,
    description: 'Ward, district and city; kept when piiHidden is true',
  })
  area!: OwnDeliveryAreaDto;

  @ApiProperty({
    description:
      'True once the trip is CLOSED: recipient name and phone, the detailed address, the actual recipient name and the pinned location are hidden.',
  })
  piiHidden!: boolean;

  @ApiProperty({
    type: GeoPointDto,
    nullable: true,
    description:
      'The point the customer pinned; null once piiHidden is true or when there is none.',
  })
  location!: GeoPointDto | null;

  @ApiProperty({
    type: ShipperEligibilityDto,
    nullable: true,
    description:
      'D-GAP-01: may the shipper receive this package from the Store now (STAFF_RECEIVE). Present while the trip is PUBLISHED; null otherwise. A hint only: the write checks again.',
  })
  pickupEligibility!: ShipperEligibilityDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'ORD-1731580000000-ABCD',
    description:
      'D-GAP-02: business order number for display. Null when Commerce cannot answer.',
  })
  orderNo!: string | null;

  @ApiProperty({
    type: ShipperEligibilityDto,
    nullable: true,
    description:
      'DEL-BE-01: may the shipper scan the recipient QR now (VERIFY_RECIPIENT). Present while the trip is PUBLISHED or IN_PROGRESS; null otherwise. A hint only: the write checks again.',
  })
  verifyEligibility!: ShipperEligibilityDto | null;

  @ApiProperty({
    type: ShipperEligibilityDto,
    nullable: true,
    description:
      'DEL-BE-01: may the shipper complete the handover now (COMPLETE_DELIVERY). Present while the trip is PUBLISHED or IN_PROGRESS; null otherwise. The write also re-checks the latest Final QC proof, which this hint does not read.',
  })
  completeEligibility!: ShipperEligibilityDto | null;
}

export class OwnDeliveryPackageCodesDto {
  @ApiProperty()
  packageCode!: string;

  @ApiProperty()
  sealCode!: string;
}

export class OwnDeliveryCustodyReceiptDto {
  @ApiProperty()
  packageCode!: string;

  @ApiProperty()
  sealCode!: string;

  @ApiProperty({ enum: DELIVERY_PACKAGE_CONDITIONS })
  condition!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;
}

export class OwnDeliveryCustodyReportDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;

  @ApiPropertyOptional({ enum: DELIVERY_DISPATCH_ISSUES })
  issueCode?: string;

  @ApiPropertyOptional({
    description:
      'Code the shipper observed; absent for MISSING_PACKAGE (no physical package)',
  })
  packageCode?: string;

  @ApiPropertyOptional({
    description:
      'Seal the shipper observed; absent for MISSING_PACKAGE (no physical package)',
  })
  sealCode?: string;

  @ApiProperty({ enum: DELIVERY_PACKAGE_CONDITIONS })
  condition!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiProperty({
    enum: DISPATCH_EXCEPTION_STATUSES,
    description:
      'OPEN until the exception is processed (resolved by the Store or Manager, or the package returned)',
  })
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  resolvedAt?: string;
}

export class OwnDeliveryCustodyEventDto {
  @ApiProperty({ enum: OWN_DELIVERY_CUSTODY_EVENT_TYPES })
  type!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiPropertyOptional({
    enum: DELIVERY_DISPATCH_ISSUES,
    description: 'DISPATCH_EXCEPTION only',
  })
  issueCode?: string;

  @ApiPropertyOptional({ enum: DELIVERY_PACKAGE_CONDITIONS })
  condition?: string;

  @ApiPropertyOptional({
    enum: DISPATCH_EXCEPTION_STATUSES,
    description: 'DISPATCH_EXCEPTION only',
  })
  status?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'DISPATCH_EXCEPTION only, once RESOLVED',
  })
  resolvedAt?: string;
}

export class OwnDeliveryCustodyDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the shipper scanned the package (STAFF_RECEIVE) on the current trip; absent until then',
  })
  scannedAt?: string;

  @ApiProperty({
    description:
      'Legacy: code from the scan, else from the report; empty until the shipper observed the package. Prefer received / reported.',
  })
  packageCode!: string;

  @ApiProperty({
    description:
      'Legacy: seal from the scan, else from the report; empty until observed. Prefer received / reported.',
  })
  sealCode!: string;

  @ApiProperty({
    description:
      'Legacy: one of ' +
      DELIVERY_PACKAGE_CONDITIONS.join(', ') +
      ' from the scan, else from the report; empty until observed.',
  })
  condition!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'D-GAP-04: when the Store released the package on the current trip (STORE_RELEASE); absent until released',
  })
  releasedAt?: string;

  @ApiPropertyOptional({
    type: OwnDeliveryPackageCodesDto,
    description: 'D-GAP-04: package and seal codes from the trip manifest',
  })
  expected?: OwnDeliveryPackageCodesDto;

  @ApiPropertyOptional({
    type: OwnDeliveryCustodyReceiptDto,
    description: 'D-GAP-04: what the shipper scanned on receipt',
  })
  received?: OwnDeliveryCustodyReceiptDto;

  @ApiPropertyOptional({
    type: OwnDeliveryCustodyReportDto,
    description:
      "D-GAP-04: the shipper's latest dispatch exception on the current trip",
  })
  reported?: OwnDeliveryCustodyReportDto;

  @ApiProperty({
    type: [OwnDeliveryCustodyEventDto],
    description:
      'D-GAP-04: STORE_RELEASE, STAFF_RECEIVE, DISPATCH_EXCEPTION and STORE_RETURN_RECEIVE of this attempt on its current trip, oldest first. Never earlier attempts or other trips.',
  })
  events!: OwnDeliveryCustodyEventDto[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Dispatch exception the shipper reported on the current trip',
  })
  exceptionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  recoveryId?: string;
}

export class OwnDeliveryHandoverSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ enum: OWN_DELIVERY_SESSION_STATUSES })
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'End of the 15-minute window after the QR scan (verifiedAt + 15 minutes); null before a scan',
  })
  verificationExpiresAt!: string | null;

  @ApiProperty({
    description:
      'Display only: the session is VERIFIED by this shipper via QR within the last 15 minutes, the delivery is OUT_FOR_DELIVERY on an IN_PROGRESS trip, it has no handover record and no unpaid redelivery fee. A scan older than 15 minutes gives false. POST /fulfillment/deliveries/{deliveryId}/complete still checks everything itself.',
  })
  canComplete!: boolean;
}

export class OwnDeliveryHandoverDto {
  @ApiProperty({ format: 'uuid' })
  handoverRecordId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiPropertyOptional()
  actualRecipientName?: string;

  @ApiPropertyOptional()
  actualRecipientRelation?: string;
}

export class OwnDeliveryFailureDto {
  @ApiProperty({ format: 'date-time' })
  failedAt!: string;

  @ApiProperty({ enum: DELIVERY_FAILURE_REASONS })
  reasonCode!: string;

  @ApiPropertyOptional()
  note?: string;
}

export class OwnDeliveryTimelineEventDto {
  @ApiProperty({ enum: OWN_DELIVERY_TIMELINE_TYPES })
  type!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiPropertyOptional({
    enum: OWN_DELIVERY_TIMELINE_ACTORS,
    description:
      'Role only, never a person; absent when the record does not say',
  })
  actorRole?: string;
}

export class AppliedDeliveryRequestDto {
  @ApiProperty({ enum: OWN_DELIVERY_APPLIED_ACTIONS })
  action!: string;

  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ format: 'date-time' })
  appliedAt!: string;
}

export class OwnDeliveryPreviousAttemptDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ enum: DELIVERY_FAILURE_REASONS })
  failureReason?: string;
}

export class OwnDeliveryAppointmentDto {
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-15' })
  date!: string;

  @ApiPropertyOptional({
    type: DeliveryWindowDto,
    description: 'The booked window of this attempt, when it is on that date',
  })
  window?: DeliveryWindowDto;

  @ApiProperty({ example: 'SCHEDULED' })
  status!: string;
}

export class OwnDeliveryRingDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ description: 'Position of the ring in the order, from 1' })
  itemNo!: number;

  @ApiPropertyOptional({
    description: 'Absent when Commerce could not be read',
  })
  materialName?: string;

  @ApiPropertyOptional({
    description: 'Ring size; absent when Commerce could not be read',
  })
  size?: number;

  @ApiPropertyOptional({
    description:
      'D-GAP-06: ring template name; absent when Commerce could not be read',
  })
  templateName?: string;
}

export class OwnDeliveryFulfillmentModeChangeDto {
  @ApiProperty({ example: 'DELIVERY' })
  originalMode!: string;

  @ApiProperty({ format: 'date-time' })
  changedAt!: string;

  @ApiProperty({ enum: DELIVERY_PICKUP_FALLBACK_REASONS })
  reason!: string;
}

export class OwnDeliveryDetailDto {
  @ApiProperty({ type: OwnDeliveryStopDto })
  delivery!: OwnDeliveryStopDto;

  @ApiProperty({ type: OwnDeliveryCustodyDto, nullable: true })
  custody!: OwnDeliveryCustodyDto | null;

  @ApiProperty({ type: OwnDeliveryHandoverSessionDto, nullable: true })
  handoverSession!: OwnDeliveryHandoverSessionDto | null;

  @ApiProperty({ type: OwnDeliveryHandoverDto, nullable: true })
  handover!: OwnDeliveryHandoverDto | null;

  @ApiProperty({ type: OwnDeliveryFailureDto, nullable: true })
  failure!: OwnDeliveryFailureDto | null;

  @ApiProperty({
    type: [AppliedDeliveryRequestDto],
    description:
      "The signed-in shipper's own requests applied to this delivery and its current trip, oldest first",
  })
  appliedRequests!: AppliedDeliveryRequestDto[];

  @ApiProperty({
    type: [OwnDeliveryTimelineEventDto],
    description:
      'DEL-BE-03: milestones that really happened to this attempt on its current trip, oldest first (Store release, receipt, dispatch exception, trip start, QR verification, handover, failure, operational return, Store receipt, trip close). A missing record leaves its milestone out; empty when the delivery is not on a trip.',
  })
  timeline!: OwnDeliveryTimelineEventDto[];

  @ApiProperty({
    type: OwnDeliveryPreviousAttemptDto,
    nullable: true,
    description:
      'The attempt this redelivery replaces; null on a first attempt',
  })
  previousAttempt!: OwnDeliveryPreviousAttemptDto | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The redelivery opened after this attempt, if any',
  })
  nextDeliveryId!: string | null;

  @ApiProperty({ type: OwnDeliveryAppointmentDto, nullable: true })
  appointment!: OwnDeliveryAppointmentDto | null;

  @ApiProperty({
    enum: OWN_DELIVERY_REDELIVERY_FEES,
    nullable: true,
    description:
      'Redelivery fee state, never the amount. Null on a first attempt. UNPAID: do not deliver (completion is refused).',
  })
  redeliveryFee!: string | null;

  @ApiProperty({
    type: DeliveryReturnReceiptDto,
    nullable: true,
    description:
      'The Store received this attempt back (STORE_RETURN_RECEIVE) on its current trip; null while pending. The shipper never records it.',
  })
  returnReceipt!: DeliveryReturnReceiptDto | null;

  @ApiProperty({
    type: [OwnDeliveryRingDto],
    description:
      'Rings of the package, by itemNo; use their ringItemId in a dispatch exception. No price or engraving content.',
  })
  rings!: OwnDeliveryRingDto[];

  @ApiProperty({
    type: OwnDeliveryFulfillmentModeChangeDto,
    nullable: true,
    description:
      'The order was switched from home delivery to Store pickup. Null when never switched, or when fulfillmentModeChangeStatus is UNKNOWN.',
  })
  fulfillmentModeChange!: OwnDeliveryFulfillmentModeChangeDto | null;

  @ApiProperty({
    enum: FULFILLMENT_MODE_CHANGE_STATUSES,
    description:
      'UNKNOWN: Commerce could not be read, so fulfillmentModeChange is not known (the rest of the read is complete)',
  })
  fulfillmentModeChangeStatus!: string;

  @ApiProperty({
    type: ShipperStoreDto,
    nullable: true,
    description: 'The Store; null when not configured.',
  })
  store!: ShipperStoreDto | null;
}

export class ListOwnDeliveryHistoryQueryDto {
  @ApiPropertyOptional({
    format: 'date',
    description:
      'Vietnam date, default today - 30 days; earlier than today - 30 days gives 400',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Vietnam date, default today; later than today gives 400',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 10000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class OwnDeliveryHistoryStopDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty()
  sequence!: number;

  @ApiProperty()
  packageCode!: string;

  @ApiProperty({
    description:
      'The stop left the trip after it was published (requeued after close or trip cancelled)',
  })
  removed!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  removedAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Current delivery status; null for a removed stop',
  })
  status!: string | null;

  @ApiProperty({
    type: String,
    enum: DELIVERY_FAILURE_REASONS,
    nullable: true,
    description: 'Null for a removed stop',
  })
  failureReason!: string | null;

  @ApiProperty({ type: DeliveryReturnReceiptDto, nullable: true })
  returnReceipt!: DeliveryReturnReceiptDto | null;

  @ApiProperty({
    type: OwnDeliveryAreaDto,
    description:
      'Ward, district and city only: history never carries recipient name, phone or detailed address',
  })
  area!: OwnDeliveryAreaDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'ORD-1731580000000-ABCD',
    description:
      'D-GAP-02: business order number for display. Null when Commerce cannot answer.',
  })
  orderNo!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'DEL-BE-03: when this attempt was handed over; null otherwise',
  })
  handedOverAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'DEL-BE-03: handover record (receipt) id; null otherwise',
  })
  handoverRecordId!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'DEL-BE-03: when this attempt failed; null otherwise',
  })
  failedAt!: string | null;
}

export class OwnDeliveryHistoryTripDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ enum: ['PUBLISHED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED'] })
  status!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt!: string | null;

  @ApiProperty({ type: [OwnDeliveryHistoryStopDto] })
  stops!: OwnDeliveryHistoryStopDto[];
}
