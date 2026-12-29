import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DELIVERY_FAILURES,
  NOT_DELIVERED_REASONS,
  SHIPPER_TRIP_LIMITS,
  TRIP_LIMITS,
  type DeliveryFailure,
  type NotDeliveredReason,
} from '@app/contracts';

const {
  ARRIVING_MINUTES_DEFAULT,
  ARRIVING_MINUTES_MAX,
  ARRIVING_MINUTES_MIN,
  NOTE_LENGTH,
} = SHIPPER_TRIP_LIMITS;
const { STOPS } = TRIP_LIMITS;
const REASONS = [
  ...new Set([
    ...NOT_DELIVERED_REASONS.FAILED,
    ...NOT_DELIVERED_REASONS.REJECTED,
  ]),
];
const SCOPES = ['now', 'history'] as const;

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListOwnTripsQueryDto {
  @ApiPropertyOptional({
    enum: SCOPES,
    default: 'now',
    description:
      'now: published or on the way. history: closed in the last 30 days.',
  })
  @IsOptional()
  @IsIn(SCOPES)
  scope: (typeof SCOPES)[number] = 'now';
}

export class OwnTripParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tripId!: string;
}

export class OwnDeliveryParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  deliveryId!: string;
}

export class StartTripBodyDto {
  @ApiProperty({
    format: 'uuid',
    type: String,
    isArray: true,
    minItems: 1,
    maxItems: STOPS,
    description:
      'The orders whose parcels the shipper has checked: exactly those of the trip',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(STOPS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  orderIds!: string[];
}

export class ReportParcelIssueBodyDto {
  @ApiProperty({
    maxLength: NOTE_LENGTH,
    example: 'Hộp bị móp, tem niêm phong rách',
  })
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  note!: string;
}

export class AnnounceArrivalBodyDto {
  @ApiPropertyOptional({
    minimum: ARRIVING_MINUTES_MIN,
    maximum: ARRIVING_MINUTES_MAX,
    default: ARRIVING_MINUTES_DEFAULT,
  })
  @IsOptional()
  @IsInt()
  @Min(ARRIVING_MINUTES_MIN)
  @Max(ARRIVING_MINUTES_MAX)
  minutes: number = ARRIVING_MINUTES_DEFAULT;
}

export class CompleteDeliveryBodyDto {
  @ApiProperty({
    example: '048213',
    description: 'From the customer, typed or read from the QR',
  })
  @Transform(trimmed)
  @Matches(/^\d{6}$/)
  code!: string;
}

export class FailDeliveryBodyDto {
  @ApiProperty({
    enum: DELIVERY_FAILURES,
    description:
      'FAILED: nobody took the rings. REJECTED: the recipient saw them and did not want them.',
  })
  @IsIn(DELIVERY_FAILURES)
  result!: DeliveryFailure;

  @ApiProperty({
    enum: REASONS,
    description: `FAILED: ${NOT_DELIVERED_REASONS.FAILED.join(', ')}. REJECTED: ${NOT_DELIVERED_REASONS.REJECTED.join(', ')}.`,
  })
  @IsIn(REASONS)
  reason!: NotDeliveredReason;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description:
      'Only the shop reads it. Needed with OTHER, and with REJECTED when there is no photo.',
  })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'A photo: a private file of type IMAGE, uploaded by the same shipper with `POST /assets/uploads`',
  })
  @IsOptional()
  @IsUUID()
  evidenceAssetId?: string | null;
}
