import { ApiProperty } from '@nestjs/swagger';
import {
  DELIVERY_SHIFTS,
  DELIVERY_STATES,
  PARCEL_CONDITIONS,
  type DeliveryShift,
  type DeliveryState,
  type ParcelCondition,
} from '@app/contracts';

export class StaffDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty()
  recipientName!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: '`null`: the customer collects the order since then',
  })
  address!: string | null;

  @ApiProperty({ format: 'date', example: '2027-01-15' })
  deliveryDate!: string;

  @ApiProperty({ enum: DELIVERY_SHIFTS })
  shift!: DeliveryShift;

  @ApiProperty({ enum: DELIVERY_STATES })
  status!: DeliveryState;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  tripId!: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'TRIP-150127-S1' })
  tripCode!: string | null;

  @ApiProperty({ nullable: true, type: Number, example: 1 })
  stopNo!: number | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'What the customer is told, or will be when the trip is published',
  })
  estimatedFrom!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  estimatedTo!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  deliveredAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  failureReason!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'CUSTOMER or MEMORA; `null` while nobody has said it',
  })
  faultParty!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'The rings are back in the store',
  })
  returnedAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'The parcel is lost: when it was written down, instead of `returnedAt`',
  })
  lostAt!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'What the shipper wrote about a delivery that failed',
  })
  failureNote!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The photo of the shipper. The link ends after ten minutes; `null` also while it cannot be made.',
  })
  evidenceUrl!: string | null;

  @ApiProperty({
    enum: PARCEL_CONDITIONS,
    nullable: true,
    description: 'How the rings came back, or LOST',
  })
  returnCondition!: ParcelCondition | null;

  @ApiProperty({ nullable: true, type: String })
  returnNote!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
