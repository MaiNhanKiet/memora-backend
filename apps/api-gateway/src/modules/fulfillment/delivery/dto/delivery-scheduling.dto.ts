import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** At least one character that is not white space. */
const NOT_BLANK = /\S/;

export class UnscheduleDeliveryDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key. A repeat with the same order, reason and Manager returns the first result; the same requestId with other data is 409 DELIVERY_UNSCHEDULE_REQUEST_CONFLICT.',
  })
  @IsUUID()
  requestId!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 1000,
    description:
      'Why the Store removes the booking. Stored with the Manager in the order history; not sent to the customer.',
  })
  @IsString()
  @Matches(NOT_BLANK, { message: 'reason must not be blank' })
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The booking the Manager saw (appointmentId of GET /admin/fulfillment/deliveries). A different current booking returns 409 APPOINTMENT_CHANGED:<currentId> and nothing changes.',
  })
  @IsOptional()
  @IsUUID()
  expectedAppointmentId?: string;
}

export class UnscheduleDeliveryResultDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The delivery attempt of the order when one existed; it waits for a new date (absent for a booking without a delivery yet)',
  })
  deliveryId?: string;
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;
  @ApiProperty({ example: 'CANCELLED_BY_STORE' })
  appointmentStatus!: string;
  @ApiProperty({
    example: '2026-12-15',
    description: 'Date of the removed booking',
  })
  scheduledDate!: string;
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The DRAFT trip the delivery was removed from',
  })
  tripId?: string;
  @ApiProperty({ format: 'date-time' })
  unscheduledAt!: string;
}

export class ListUnbookedOverdueQueryDto {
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

export class UnbookedOverdueNoteDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key. A repeat with the same note and Manager returns the case; the same requestId with other data is 409 UNBOOKED_DELIVERY_NOTE_CONFLICT.',
  })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @Matches(NOT_BLANK, { message: 'note must not be blank' })
  @MaxLength(1000)
  note!: string;
}

export class UnbookedDeliveryLastBookingDto {
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;
  @ApiProperty({ example: '2026-11-20' })
  date!: string;
  @ApiProperty({
    example: 'CANCELLED',
    description:
      'CANCELLED (released for non-payment or after a failed attempt), CANCELLED_BY_STORE, CANCELLED_BY_CUSTOMER (the customer declined the D-1 window), SUPERSEDED, SCHEDULED or COMPLETED',
  })
  status!: string;
  @ApiProperty({ format: 'date-time' })
  bookedAt!: string;
}

export class UnbookedOverdueDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty({
    format: 'date-time',
    description: 'When the "QC passed, please book" email was sent',
  })
  startedAt!: string;
  @ApiProperty({ example: 2_678_400 })
  accumulatedSeconds!: number;
  @ApiProperty({
    example: 31,
    description: 'Whole days without a valid booking up to now',
  })
  accumulatedDays!: number;
  @ApiProperty({
    description: 'True while the order has no valid booking',
  })
  running!: boolean;
  @ApiPropertyOptional({
    enum: ['VALID_BOOKING', 'STORE_UNSCHEDULED'],
    description: 'Why the clock is paused (absent while it runs)',
  })
  pausedReason?: string;
  @ApiProperty({ format: 'date-time' })
  escalatedAt!: string;
  @ApiPropertyOptional()
  managerNote?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  managerNoteAt?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  managerNoteByUserId?: string;
  @ApiPropertyOptional({ type: UnbookedDeliveryLastBookingDto })
  lastBooking?: UnbookedDeliveryLastBookingDto;
}
