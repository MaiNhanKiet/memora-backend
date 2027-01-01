import { ApiProperty } from '@nestjs/swagger';
import {
  DELIVERY_SHIFTS,
  DELIVERY_STATES,
  NO_TRIP_CAUSES,
  TRIP_SHIFTS,
  TRIP_STATES,
  type DeliveryShift,
  type DeliveryState,
  type NoTripCause,
  type TripShift,
  type TripState,
} from '@app/contracts';

export class DeliveryTripDto {
  @ApiProperty({ format: 'uuid' })
  tripId!: string;

  @ApiProperty({
    example: 'TRIP-150127-S1',
    description: 'S is the morning, C the afternoon',
  })
  tripCode!: string;

  @ApiProperty({ format: 'date', example: '2027-01-15' })
  tripDate!: string;

  @ApiProperty({ enum: TRIP_SHIFTS })
  shift!: TripShift;

  @ApiProperty({
    enum: TRIP_STATES,
    description:
      'DRAFT: only the shop sees it. PUBLISHED: the shipper and the customers know it.',
  })
  status!: TripState;

  @ApiProperty({ format: 'uuid' })
  shipperUserId!: string;

  @ApiProperty()
  shipperName!: string;

  @ApiProperty({ example: 6 })
  stopCount!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 184,
    description:
      'Driving and stops, until back in the store. `null` without stops, or while driving times cannot be asked.',
  })
  minutes!: number | null;

  @ApiProperty({ format: 'date-time', description: 'It leaves the store' })
  startsAt!: string;

  @ApiProperty({ format: 'date-time', description: 'It has to be back' })
  backBy!: string;
}

export class UnassignedDeliveryDto {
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

  @ApiProperty()
  address!: string;

  @ApiProperty({ enum: DELIVERY_SHIFTS })
  shift!: DeliveryShift;

  @ApiProperty({
    enum: NO_TRIP_CAUSES,
    description:
      'NEW: no plan has looked at it yet. TAKEN_OFF: its trip was cancelled, or its stop was left out. NO_SHIPPER, NO_ROOM: the last plan found nobody free in its shift, or no room in a trip. TOO_LATE: its shift has left.',
  })
  cause!: NoTripCause;
}

export class DeliveryTripDayDto {
  @ApiProperty({
    type: DeliveryTripDto,
    isArray: true,
    description: 'The morning first',
  })
  trips!: DeliveryTripDto[];

  @ApiProperty({
    type: UnassignedDeliveryDto,
    isArray: true,
    description: 'Bookings without a trip, whatever `status` was asked',
  })
  unassigned!: UnassignedDeliveryDto[];
}

export class ListedDeliveryDayDto extends DeliveryTripDayDto {
  @ApiProperty({ description: 'A plan was made for this day' })
  isPlanned!: boolean;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'From then on no customer books the day, so it can be planned. `null` while the settings cannot be asked.',
  })
  plannedFrom!: string | null;

  @ApiProperty({
    example: 0,
    description:
      'Requests for this very day that nobody has decided. No trip of its afternoon can be published before.',
  })
  waitingSameDayCount!: number;
}

export class PlannedDeliveryDayDto extends DeliveryTripDayDto {
  @ApiProperty({
    example: 0,
    description: 'Bookings that this plan found no trip for',
  })
  leftOutCount!: number;
}

export class DeliveryTripStopDto {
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

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty()
  address!: string;

  @ApiProperty({ nullable: true, type: String })
  addressNote!: string | null;

  @ApiProperty({ example: 10.7769 })
  lat!: number;

  @ApiProperty({ example: 106.7009 })
  lng!: number;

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

  @ApiProperty({ example: 2 })
  ringCount!: number;

  @ApiProperty({ enum: DELIVERY_STATES })
  status!: DeliveryState;

  @ApiProperty({ description: 'The order is paid in full' })
  isPaid!: boolean;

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
    description: 'What the shipper last said about the parcel before the start',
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

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'OUT_FOR_DELIVERY: too many wrong codes, the customer needs a new one. `null` in another state and while the codes cannot be read.',
  })
  isCodeLocked!: boolean | null;
}

export class TripCandidateDto {
  @ApiProperty({ format: 'uuid' })
  shipperUserId!: string;

  @ApiProperty()
  fullName!: string;
}

export class DeliveryTripDetailDto extends DeliveryTripDto {
  @ApiProperty({
    type: DeliveryTripStopDto,
    isArray: true,
    description: 'In the order of driving',
  })
  stops!: DeliveryTripStopDto[];

  @ApiProperty({
    type: TripCandidateDto,
    isArray: true,
    description:
      'Who could take it over: works in the shift and has no trip in it. Empty from the start of the trip on.',
  })
  candidates!: TripCandidateDto[];
}
