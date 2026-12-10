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
  DELIVERY_FAILURE_REASONS,
  OWN_DELIVERY_APPLIED_ACTIONS,
  OWN_DELIVERY_SESSION_STATUSES,
  type DeliveryListStatus,
} from '@app/contracts';
import { DeliveryTripDto } from './delivery-trip.dto';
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
      'Own trips from today to today + 6 days (Vietnam time): PUBLISHED, IN_PROGRESS and CLOSED only, never DRAFT or CANCELLED. Each stop carries orderId, attemptNo and status of its delivery, including DELIVERED and RETURNED_TO_STORE stops; join stops to `deliveries` by deliveryId. publishedAt, startedAt and closedAt are always present (null until that step).',
  })
  trips!: DeliveryTripDto[];

  @ApiProperty({
    format: 'date-time',
    description:
      'Time of the single database snapshot both `deliveries` and `trips` were read from',
  })
  asOf!: string;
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

  @ApiProperty({ type: DeliveryRecipientDto })
  recipient!: DeliveryRecipientDto;

  @ApiProperty({ type: DeliveryAddressDto })
  address!: DeliveryAddressDto;
}

export class OwnDeliveryCustodyDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the shipper scanned the package (STAFF_RECEIVE) on the current trip; absent when they only reported a dispatch exception',
  })
  scannedAt?: string;

  @ApiProperty()
  packageCode!: string;

  @ApiProperty()
  sealCode!: string;

  @ApiProperty({ enum: DELIVERY_PACKAGE_CONDITIONS })
  condition!: string;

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

export class AppliedDeliveryRequestDto {
  @ApiProperty({ enum: OWN_DELIVERY_APPLIED_ACTIONS })
  action!: string;

  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ format: 'date-time' })
  appliedAt!: string;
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
}
