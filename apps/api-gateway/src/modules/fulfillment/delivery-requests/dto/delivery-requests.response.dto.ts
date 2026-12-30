import { ApiProperty } from '@nestjs/swagger';
import {
  SAME_DAY_CAUSES,
  TRIP_SHIFTS,
  type SameDayCause,
  type TripShift,
} from '@app/contracts';
import {
  DeliveryRequestDto,
  OrderDeliveryAddressDto,
} from '../../../ordering/checkout-orders/dto/orders.response.dto';
import { DeliveryAppointmentDto } from '../../delivery-booking/dto/delivery-booking.response.dto';

export class ListedDeliveryRequestDto extends DeliveryRequestDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ example: 'Lan' })
  customerName!: string;

  @ApiProperty({ example: 'Lan Anh' })
  recipientName!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty({
    type: OrderDeliveryAddressDto,
    nullable: true,
    description:
      'Of the order as it is now. `null`: it is to be collected at the store.',
  })
  orderAddress!: OrderDeliveryAddressDto | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 12.4,
    description:
      'By road from the store to where the customer wants the rings. `null` while it cannot be asked.',
  })
  distanceKm!: number | null;

  @ApiProperty({
    type: DeliveryAppointmentDto,
    nullable: true,
    description: 'The day that is booked now',
  })
  booking!: DeliveryAppointmentDto | null;

  @ApiProperty({ description: 'Nothing is left to pay' })
  isPaid!: boolean;

  @ApiProperty({ description: '`feeVnd` can be set in a proposal' })
  canChangeFee!: boolean;
}

export class SameDayFitDto extends ListedDeliveryRequestDto {
  @ApiProperty({ description: 'It has room this afternoon' })
  fits!: boolean;

  @ApiProperty({
    enum: SAME_DAY_CAUSES,
    nullable: true,
    description:
      'Why it does not fit. NOT_POSSIBLE: its order cannot be delivered today any more. NO_SHIPPER: nobody without a published trip works. NO_ROOM: not even alone. OTHERS_FIRST: it would, but more requests fit without it.',
  })
  cause!: SameDayCause | null;
}

export class SameDayStopDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty()
  address!: string;

  @ApiProperty({
    format: 'uuid',
    type: String,
    nullable: true,
    description: '`null`: it was booked for today before',
  })
  requestId!: string | null;

  @ApiProperty({ format: 'date-time' })
  estimatedAt!: string;
}

export class SameDayTripDto {
  @ApiProperty({ enum: TRIP_SHIFTS })
  shift!: TripShift;

  @ApiProperty({
    example: 184,
    description: 'Driving and stops, until back in the store',
  })
  minutes!: number;

  @ApiProperty({ format: 'date-time', description: 'It leaves the store' })
  startsAt!: string;

  @ApiProperty({ format: 'date-time', description: 'It has to be back' })
  backBy!: string;

  @ApiProperty({ type: SameDayStopDto, isArray: true })
  stops!: SameDayStopDto[];
}

export class SameDayPlanDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  date!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Until then customers can ask, from then on it is decided',
  })
  decideFrom!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Then the open requests are declined',
  })
  decideUntil!: string;

  @ApiProperty({
    type: SameDayFitDto,
    isArray: true,
    description: 'Those nobody has decided, the oldest first',
  })
  requests!: SameDayFitDto[];

  @ApiProperty({
    type: SameDayTripDto,
    isArray: true,
    description:
      'The trips of today as they would be with the requests that fit, without the published ones',
  })
  trips!: SameDayTripDto[];
}
