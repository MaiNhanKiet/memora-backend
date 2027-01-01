import { ApiProperty } from '@nestjs/swagger';
import {
  ORDER_COMPONENT_TYPES,
  REWORK_REASONS,
  type OrderComponentType,
  type ReworkReason,
} from '@app/contracts';
import {
  OrderDeliveryDto,
  OrderFieldsDto,
  OrderListItemDto,
  OrderRingDto,
} from '../../checkout-orders/dto/orders.response.dto';
import { OrderPaymentDto } from '../../payments/dto/order-payment.dto';
import { AdminOrderShortageDto } from '../../shortages/dto/shortages.response.dto';

export class AdminOrderListItemDto extends OrderListItemDto {
  @ApiProperty({ example: 'Lan Anh' })
  recipientName!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty({
    description: 'Paid, and a blank or a stone of a ring is not held yet',
  })
  waitingForStock!: boolean;

  @ApiProperty({
    description: 'Paid, and the fingerprint of a ring is still to be taken',
  })
  waitingForFingerprint!: boolean;
}

class OrderAllocationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'To scrap or release it, and for `issuedParts` of a cancel',
  })
  allocationId!: string;

  @ApiProperty({ format: 'uuid' })
  lotId!: string;

  @ApiProperty({ example: 'LOT-CZ-01' })
  lotCode!: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    enum: ['RESERVED', 'ISSUED'],
    description: 'RESERVED: held for this ring. ISSUED: a Jeweler has it.',
  })
  status!: 'RESERVED' | 'ISSUED';
}

class OrderComponentDto {
  @ApiProperty({ format: 'uuid' })
  componentId!: string;

  @ApiProperty({
    enum: ORDER_COMPONENT_TYPES,
    description: 'CUSTOM_BLANK: made by a workshop, never held from stock',
  })
  componentType!: OrderComponentType;

  @ApiProperty({ type: String, nullable: true, example: 'CZ-RD-5' })
  sku!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'CZ tròn 5 mm' })
  name!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MAIN',
    description: 'GEMSTONE',
  })
  positionCode!: string | null;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 1, description: 'What `allocations` add up to' })
  quantityHeld!: number;

  @ApiProperty({ type: [OrderAllocationDto] })
  allocations!: OrderAllocationDto[];
}

class OrderRingReworkDto {
  @ApiProperty({
    enum: REWORK_REASONS,
    description:
      'LOST: its parcel is gone. REFUSED: the customer did not take it.',
  })
  reason!: ReworkReason;

  @ApiProperty({
    example: 'Khách thấy mặt đá bị xước',
    description: 'What the Manager wrote',
  })
  note!: string;

  @ApiProperty({ format: 'date-time' })
  decidedAt!: string;
}

export class AdminOrderRingDto extends OrderRingDto {
  @ApiProperty({ type: [OrderComponentDto] })
  components!: OrderComponentDto[];

  @ApiProperty()
  waitingForStock!: boolean;

  @ApiProperty({
    type: OrderRingReworkDto,
    nullable: true,
    description:
      'The last time it had to be made again. It stays when the ring is ready once more.',
  })
  rework!: OrderRingReworkDto | null;
}

class OrderCustomerDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Lan Anh' })
  fullName!: string;

  @ApiProperty({ enum: ['REGISTERED', 'GUEST'] })
  accountType!: 'REGISTERED' | 'GUEST';

  @ApiProperty({ type: String, nullable: true, example: 'lan@example.com' })
  email!: string | null;
}

export class AdminOrderPaymentDto extends OrderPaymentDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'FT26363123456789',
    description: 'Of the bank. It can be as short as four digits: not unique.',
  })
  transactionCode!: string | null;
}

class AdminOrderDeliveryDto extends OrderDeliveryDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'For staff with `delivery.manage` or `order.manage`, when it is on a trip',
  })
  tripId!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'TRIP-150127-S1' })
  tripCode!: string | null;
}

export class AdminOrderDto extends OrderFieldsDto {
  @ApiProperty({
    type: [AdminOrderDeliveryDto],
    description: 'Newest first, without those that were cancelled',
  })
  declare deliveries: AdminOrderDeliveryDto[];

  @ApiProperty({ type: OrderCustomerDto, nullable: true })
  customer!: OrderCustomerDto | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'The rings are ready and nobody takes them: from then on the order can be cancelled without `customerAgreed` as long as only the deposit is kept. Whatever happens to the order or its delivery moves it. Null: the customer did not agree to it, or the order does not wait for them.',
  })
  depositKeepableFrom!: string | null;

  @ApiProperty({ type: [AdminOrderRingDto] })
  rings!: AdminOrderRingDto[];

  @ApiProperty({ type: [AdminOrderPaymentDto], description: 'Oldest first' })
  payments!: AdminOrderPaymentDto[];

  @ApiProperty({
    type: [AdminOrderShortageDto],
    description: 'Parts that are missing now, the oldest first',
  })
  shortages!: AdminOrderShortageDto[];
}

export class OrderStageCountsDto {
  @ApiProperty({ example: 3 })
  pendingDeposit!: number;

  @ApiProperty({ example: 12 })
  processing!: number;

  @ApiProperty({ example: 2 })
  readyForFulfillment!: number;

  @ApiProperty({ example: 0 })
  deliveryFailed!: number;

  @ApiProperty({ example: 1 })
  refundPending!: number;

  @ApiProperty({ example: 40 })
  completed!: number;

  @ApiProperty({ example: 5 })
  cancelled!: number;
}

export class OrderActionCountsDto {
  @ApiProperty({ example: 2, description: 'Orders, as `waiting=STOCK`' })
  waitingForStock!: number;

  @ApiProperty({ example: 1, description: 'Orders, as `waiting=FINGERPRINT`' })
  waitingForFingerprint!: number;

  @ApiProperty({
    example: 4,
    description: 'Orders with a ring that waits for nothing but a Jeweler',
  })
  readyToAssign!: number;

  @ApiProperty({ example: 1, description: 'Orders with money to give back' })
  refundPending!: number;
}

class OrderEventActorDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Lan Anh' })
  fullName!: string;
}

export class OrderEventDto {
  @ApiProperty({ format: 'uuid' })
  eventId!: string;

  @ApiProperty({ example: 'ORDER_DEPOSIT_PAID' })
  action!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiProperty({
    type: OrderEventActorDto,
    nullable: true,
    description: 'Null: the system',
  })
  actor!: OrderEventActorDto | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    example: { status: ['PENDING_DEPOSIT', 'PROCESSING'] },
    description: 'Every field that changed as `[before, after]`',
  })
  changes!: Record<string, unknown> | null;
}
