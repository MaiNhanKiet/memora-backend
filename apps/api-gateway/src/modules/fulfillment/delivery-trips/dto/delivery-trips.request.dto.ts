import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  TRIP_LIMITS,
  TRIP_SHIFTS,
  TRIP_STATES,
  type TripShift,
  type TripState,
} from '@app/contracts';

const { REASON_LENGTH, STOPS } = TRIP_LIMITS;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ListDeliveryTripsQueryDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  @Matches(DAY)
  date!: string;

  @ApiPropertyOptional({
    enum: TRIP_SHIFTS,
    description: 'Of the trips, and of the bookings without one',
  })
  @IsOptional()
  @IsIn(TRIP_SHIFTS)
  shift?: TripShift;

  @ApiPropertyOptional({
    enum: TRIP_STATES,
    description: 'Of the trips. Without it: the cancelled ones too.',
  })
  @IsOptional()
  @IsIn(TRIP_STATES)
  status?: TripState;
}

export class DeliveryTripParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tripId!: string;
}

export class PlanDeliveryTripsBodyDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  @Matches(DAY)
  date!: string;
}

export class SetTripStopsBodyDto {
  @ApiProperty({
    format: 'uuid',
    type: String,
    isArray: true,
    minItems: 1,
    maxItems: STOPS,
    description: 'All stops of the trip, in the order of driving',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(STOPS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  deliveryIds!: string[];
}

export class CancelDeliveryTripBodyDto {
  @ApiProperty({ maxLength: REASON_LENGTH, example: 'Xe hỏng' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(REASON_LENGTH)
  reason!: string;
}

export class ReassignDeliveryTripBodyDto extends CancelDeliveryTripBodyDto {
  @ApiProperty({ format: 'uuid', description: 'One of `candidates`' })
  @IsUUID()
  shipperUserId!: string;
}
