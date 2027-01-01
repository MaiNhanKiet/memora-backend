import { ApiProperty } from '@nestjs/swagger';
import {
  DELIVERY_SHIFTS,
  DELIVERY_SLOT_BLOCKS,
  DELIVERY_STATES,
  type DeliveryShift,
  type DeliverySlotBlock,
  type DeliveryState,
} from '@app/contracts';

export class DeliveryAppointmentDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'date', example: '2027-01-15' })
  deliveryDate!: string;

  @ApiProperty({ enum: DELIVERY_SHIFTS })
  shift!: DeliveryShift;

  @ApiProperty({
    enum: DELIVERY_STATES,
    description:
      'HOLD: pay the balance before `holdExpiresAt`, then it is BOOKED',
  })
  status!: DeliveryState;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  holdExpiresAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Known from the moment the trip is published',
  })
  estimatedFrom!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  estimatedTo!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  deliveredAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  failureReason!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'The rings are back in the store',
  })
  returnedAt!: string | null;
}

export class DeliverySlotShiftDto {
  @ApiProperty({ enum: DELIVERY_SHIFTS })
  shift!: DeliveryShift;

  @ApiProperty()
  isFree!: boolean;

  @ApiProperty({
    enum: DELIVERY_SLOT_BLOCKS,
    nullable: true,
    description: 'Why it is not free',
  })
  blockedBy!: DeliverySlotBlock | null;
}

export class DeliverySlotDayDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  date!: string;

  @ApiProperty({ description: '1 is Monday, 7 is Sunday', example: 5 })
  weekday!: number;

  @ApiProperty({
    type: DeliverySlotShiftDto,
    isArray: true,
    description: 'MORNING, AFTERNOON, ALL_DAY',
  })
  shifts!: DeliverySlotShiftDto[];
}

export class DeliverySlotsDto {
  @ApiProperty({
    type: DeliverySlotDayDto,
    isArray: true,
    description: 'Every day that can be chosen now, without holidays',
  })
  days!: DeliverySlotDayDto[];

  @ApiProperty({
    type: DeliveryAppointmentDto,
    nullable: true,
    description: 'What was chosen before. Another day takes its place.',
  })
  current!: DeliveryAppointmentDto | null;
}
