import { ApiProperty } from '@nestjs/swagger';
import {
  DELIVERY_SHIFTS,
  DELIVERY_STATES,
  type DeliveryShift,
  type DeliveryState,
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

  @ApiProperty({ example: '0901234567' })
  recipientPhone!: string;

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

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
