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
import { Type } from 'class-transformer';
import {
  DELIVERY_CUSTODY_ACTIONS,
  DELIVERY_FAILURE_REASONS,
  DELIVERY_PACKAGE_CONDITIONS,
  SHIPPER_TRIP_ACTIONS,
  type ActOnOwnDeliveryTripRequest,
  type RecordDeliveryCustodyRequest,
  type ReportDeliveryFailedRequest,
} from '@app/contracts';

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
}

export class DeliveryPreviewStopDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty()
  sequence!: number;
  @ApiProperty({ format: 'date-time' })
  estimatedArrivalAt!: string;
}

export class DeliveryTripPreviewDto {
  @ApiProperty({ enum: ['AVAILABLE', 'UNAVAILABLE'] })
  status!: string;
  @ApiProperty({ type: [DeliveryPreviewStopDto] })
  stops!: DeliveryPreviewStopDto[];
  @ApiProperty({ type: [String] })
  unplannedOrderIds!: string[];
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
}

export class DeliveryTripsDto {
  @ApiProperty({ type: [DeliveryTripDto] })
  trips!: DeliveryTripDto[];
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
  @ApiProperty({ enum: ['SET_MANIFEST', 'PUBLISH', 'CLOSE', 'CANCEL'] })
  @IsIn(['SET_MANIFEST', 'PUBLISH', 'CLOSE', 'CANCEL'])
  action!: 'SET_MANIFEST' | 'PUBLISH' | 'CLOSE' | 'CANCEL';

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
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
}

export class DeliveryCustodyResultDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ enum: ['READY_FOR_PICKUP', 'PICKED_UP', 'RETURNED_TO_STORE'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  recordedAt!: string;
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
}

export class PrepareRedeliveryResultDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;
  @ApiProperty()
  status!: string;
  @ApiProperty({ example: 2 })
  attemptNo!: number;
  @ApiProperty({ example: 30000 })
  amountDue!: number;
}
