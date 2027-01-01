import { ApiProperty } from '@nestjs/swagger';
import {
  DELIVERY_STATES,
  TRIP_SHIFTS,
  TRIP_STATES,
  type DeliveryState,
  type TripShift,
  type TripState,
} from '@app/contracts';

export class ShipperTripDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({ example: 'TRIP-150127-S1' })
  tripCode!: string;

  @ApiProperty({ format: 'date', example: '2027-01-15' })
  tripDate!: string;

  @ApiProperty({ enum: TRIP_SHIFTS })
  shift!: TripShift;

  @ApiProperty({
    enum: TRIP_STATES,
    description: 'PUBLISHED, IN_PROGRESS or CLOSED',
  })
  status!: TripState;

  @ApiProperty({ example: 6 })
  stopCount!: number;

  @ApiProperty({ example: 2, description: 'Delivered, failed or rejected' })
  doneCount!: number;

  @ApiProperty({ format: 'date-time', description: 'It leaves the store' })
  startsAt!: string;

  @ApiProperty({ format: 'date-time', description: 'It has to be back' })
  backBy!: string;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  startedAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  closedAt!: string | null;
}

export class ShipperStopDto {
  @ApiProperty({ example: 1 })
  stopNo!: number;

  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty()
  recipientName!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '0901234567',
    description: '`null` once the trip is closed, as the address and the point',
  })
  recipientPhone!: string | null;

  @ApiProperty({ nullable: true, type: String })
  address!: string | null;

  @ApiProperty({ nullable: true, type: String })
  addressNote!: string | null;

  @ApiProperty({ nullable: true, type: Number, example: 10.7769 })
  lat!: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 106.7009 })
  lng!: number | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'What the customer was told',
  })
  estimatedFrom!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  estimatedTo!: string | null;

  @ApiProperty({ example: 2 })
  ringCount!: number;

  @ApiProperty({ enum: DELIVERY_STATES })
  status!: DeliveryState;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  deliveredAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  failureReason!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'The Manager has the rings back',
  })
  returnedAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'The Manager wrote down that the parcel is lost, instead of `returnedAt`',
  })
  lostAt!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'What the shipper said about the parcel before the start',
  })
  parcelIssue!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  parcelIssueAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'When the customer was told that the shipper is nearly there',
  })
  arrivingToldAt!: string | null;
}

export class ShipperTripDetailDto extends ShipperTripDto {
  @ApiProperty({
    type: ShipperStopDto,
    isArray: true,
    description: 'In the order of driving',
  })
  stops!: ShipperStopDto[];
}
