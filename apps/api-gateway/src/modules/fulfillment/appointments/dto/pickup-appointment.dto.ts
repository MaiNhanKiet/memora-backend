import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsISO8601,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  DeliveryAddressDto,
  DeliveryRecipientDto,
} from '../../delivery/dto/delivery.dto';

export class SetPickupAppointmentDto {
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  @ValidateIf((_dto: SetPickupAppointmentDto, value: unknown) => value !== null)
  @IsUUID()
  expectedAppointmentId!: string | null;

  @ApiProperty({ example: '2026-12-06' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}
export class SetManagedPickupAppointmentDto extends SetPickupAppointmentDto {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}
export class PickupAppointmentDto {
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;
  @ApiProperty({ example: '2026-12-06' })
  date!: string;
  @ApiProperty()
  status!: string;
}

export class SetDeliveryAppointmentDto {
  @ApiProperty({ example: '2026-12-09' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf(
    (_dto: SetDeliveryAppointmentDto, value: unknown) => value !== undefined,
  )
  @IsUUID()
  expectedAppointmentId?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiPropertyOptional({
    description:
      'Optional guard: the id of the open redelivery the customer saw, or "none" when there was none. If the currently open redelivery is different, nothing is booked and the response is 409 with message REDELIVERY_CHANGED:<currentId|none>. Omitted: current behaviour.',
    example: 'none',
  })
  @IsOptional()
  @Matches(
    /^(none|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  )
  expectedRedeliveryId?: string;

  @ApiProperty({ minimum: -90, maximum: 90, example: 10.78 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180, example: 106.7 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class DeliveryAppointmentDto extends PickupAppointmentDto {
  @ApiPropertyOptional({ format: 'date-time' })
  estimatedArrivalAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  etaUpdatedAt?: string;

  @ApiPropertyOptional({
    example: '09:00–12:00',
    description: 'Window of the latest sent D-1 reminder',
  })
  timeWindow?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Id of the current D-1 window notice the customer received (stable across email retries). Send it as expectedNoticeId of the window response. Absent until a notice was sent for the current trip.',
  })
  windowNoticeId?: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'B2 hold deadline: min(first booking of the current unpaid cycle + 24 hours, 15:00 the day before the delivery, Ho Chi Minh City). A booking not fully paid (balance and any redelivery fee) by then is released; a reschedule while unpaid keeps the cycle start, so it never adds hours.',
  })
  paymentDeadlineAt!: string;

  @ApiProperty()
  latitude!: number;

  @ApiProperty()
  longitude!: number;
}

export class DeliveryChangeAddressDto extends DeliveryAddressDto {
  @ApiProperty({ minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({
    description:
      'Ward code from GET /delivery-areas/wards. Optional during the transition; unknown codes are rejected with DELIVERY_WARD_NOT_SERVED.',
    example: '18700',
    maxLength: 20,
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  wardCode?: string;
}

export class RequestDeliveryChangeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expectedAppointmentId?: string;

  @ApiPropertyOptional({ type: DeliveryChangeAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryChangeAddressDto)
  address?: DeliveryChangeAddressDto;

  @ApiPropertyOptional({ type: DeliveryRecipientDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryRecipientDto)
  recipient?: DeliveryRecipientDto;
}

export class DecideDeliveryChangeDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expectedAppointmentId?: string;

  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}

export class DeliveryChangeStatusDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED'] })
  status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  appointmentId?: string;
}

export class DeliveryChangeDetailDto extends DeliveryChangeStatusDto {
  @ApiPropertyOptional({ type: DeliveryChangeAddressDto })
  address?: DeliveryChangeAddressDto;

  @ApiPropertyOptional({ type: DeliveryRecipientDto })
  recipient?: DeliveryRecipientDto;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  decidedAt?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Deciding staff user' })
  decidedBy?: string;

  @ApiPropertyOptional()
  decisionReason?: string;
}

export class DeliveryChangeListDto {
  @ApiProperty({ type: [DeliveryChangeDetailDto] })
  items!: DeliveryChangeDetailDto[];
}

export class RespondDeliveryWindowDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key: a retry with the same data returns the saved answer',
  })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ enum: ['OK', 'NOT_AVAILABLE'] })
  @IsIn(['OK', 'NOT_AVAILABLE'])
  response!: 'OK' | 'NOT_AVAILABLE';

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The delivery appointment the customer saw. A different current appointment returns 409 APPOINTMENT_CHANGED:<currentId>',
  })
  @IsOptional()
  @IsUUID()
  expectedAppointmentId?: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The D-1 notice the customer answers: windowNoticeId of the delivery appointment read (also the `notice` query parameter of the D-1 link). A different or missing current notice returns 409 WINDOW_NOTICE_CHANGED:<currentNoticeId|NONE>; read GET again to show the current window.',
  })
  @IsUUID()
  expectedNoticeId!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class DeliveryWindowResponseDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;

  @ApiProperty({ enum: ['OK', 'NOT_AVAILABLE'] })
  response!: string;

  @ApiPropertyOptional()
  note?: string;

  @ApiProperty({ format: 'date-time' })
  respondedAt!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Window-response answer only: the D-1 notice answered',
  })
  windowNoticeId?: string;

  @ApiPropertyOptional({
    description:
      'Window-response answer only, NOT_AVAILABLE: true when the delivery was taken off its trip (no fee, not a failed attempt) and the customer may choose a new date. A trip is published only after the answer deadline, so this is true in the normal flow; false (answer only recorded for the Store) is a defensive case for a trip that is no longer a draft.',
  })
  deliveryUnscheduled?: boolean;

  @ApiPropertyOptional({
    example: 1,
    description:
      'Window-response answer only, when deliveryUnscheduled: declines the order may still make (at most 2 per order)',
  })
  declinesRemaining?: number;

  @ApiPropertyOptional({
    description:
      'Window-response answer only, when deliveryUnscheduled: true when this was the last allowed decline. Home delivery is closed (a new booking returns 409 DELIVERY_DECLINE_LIMIT_REACHED) and the order goes to Store pickup.',
  })
  homeDeliveryClosed?: boolean;
}
