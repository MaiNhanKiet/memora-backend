import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CUSTOMER_ACTIONS,
  DELIVERY_NEXT_STEPS,
  DELIVERY_REQUEST_STATES,
  DELIVERY_REQUEST_TYPES,
  DELIVERY_SHIFTS,
  DELIVERY_STATES,
  DESIGN_TYPES,
  FULFILLMENT_METHODS,
  ORDER_STATUSES,
  ORDER_TIMELINE_CODES,
  PRICED_ENGRAVING_TYPES,
  RING_ENGRAVING_STATUSES,
  RING_ITEM_STATUSES,
  RING_MEMORY_STATES,
  type CustomerAction,
  type DeliveryNextStep,
  type DeliveryRequestState,
  type DeliveryRequestType,
  type DeliveryShift,
  type DeliveryState,
  type DesignType,
  type FulfillmentMethod,
  type OrderStatus,
  type OrderTimelineCode,
  type RingEngravingStatus,
  type RingItemStatus,
  type RingMemoryOfOrder,
} from '@app/contracts';
import {
  CatalogFileDto,
  CatalogIssueDto,
} from '../../../catalog/shared/dto/catalog.response.dto';
import { CartItemStoneDto } from '../../../design/cart/dto/cart.response.dto';
import {
  EngravingPlacementDto,
  StonePlacementDto,
} from '../../../design/shared/dto/design-parts.response.dto';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';
import {
  DepositDto,
  OrderPaymentDto,
} from '../../payments/dto/order-payment.dto';
import { OrderShortageDto } from '../../shortages/dto/shortages.response.dto';

export class OrderAmountsDto {
  @ApiProperty({ example: 1380000 })
  ringsVnd!: number;

  @ApiProperty({ example: 40000 })
  deliveryFeeVnd!: number;

  @ApiProperty({ example: 0, description: 'For example a second delivery' })
  extraFeeVnd!: number;

  @ApiProperty({ example: 1420000 })
  totalVnd!: number;

  @ApiProperty({
    example: 690000,
    description:
      'A part of `ringsVnd`, rounded up. The delivery fee is not in it.',
  })
  depositVnd!: number;

  @ApiProperty({ example: 0, description: 'Without what was given back' })
  paidVnd!: number;

  @ApiProperty({
    example: 1420000,
    description:
      '`totalVnd` - `paidVnd`. Below 0 while the customer waits for a refund of what was paid too much.',
  })
  remainingVnd!: number;
}

/** Only the fields of its type are there. */
class EngravingContentDto {
  @ApiProperty({ enum: PRICED_ENGRAVING_TYPES })
  engravingType!: string;

  @ApiProperty({ example: 'INNER_TEXT' })
  zoneCode!: string;

  @ApiPropertyOptional({ example: 'Mãi yêu', description: 'TEXT' })
  text?: string;

  @ApiPropertyOptional({ example: 'Cormorant Garamond', description: 'TEXT' })
  font?: string;

  @ApiPropertyOptional({ example: 2, description: 'TEXT' })
  heightMm?: number;

  @ApiPropertyOptional({
    example: 'BARS',
    description: 'SOUNDWAVE: how it is drawn. FINGERPRINT: the frame.',
  })
  style?: string;

  @ApiPropertyOptional({ example: 1200, description: 'SOUNDWAVE' })
  segmentStartMs?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Lời hứa',
    description: 'SOUNDWAVE, FINGERPRINT. Null: none yet, or it was deleted.',
  })
  sourceName?: string | null;

  @ApiProperty({
    description: 'A fingerprint that is taken in the store after the deposit',
  })
  needsStoreVisit!: boolean;
}

export class PreviewEngravingDto extends EngravingContentDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: '<svg xmlns="http://www.w3.org/2000/svg" ...',
    description:
      'Exactly what will be engraved, in millimetres. Null: a fingerprint, which is drawn later, or a ring with `issues`.',
  })
  svg!: string | null;
}

export class PreviewItemDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Names nothing for a ring from the shop in `buyNow`',
  })
  itemId!: string;

  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({ type: String, nullable: true, example: 'Lá xanh' })
  designName!: string | null;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  coverImage!: CatalogFileDto | null;

  @ApiProperty({ type: [CartItemStoneDto] })
  stones!: CartItemStoneDto[];

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1380000,
    description: 'Of one ring. Null: `issues` says why there is no price.',
  })
  unitPriceVnd!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 1380000 })
  subtotalVnd!: number | null;

  @ApiProperty({
    type: [PriceEstimateLineDto],
    description: 'The price of one ring',
  })
  priceLines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: [CatalogIssueDto],
    description: 'Why this ring cannot be ordered now, as in the cart',
  })
  issues!: CatalogIssueDto[];

  @ApiProperty({ type: [PreviewEngravingDto] })
  engravings!: PreviewEngravingDto[];
}

export class OrderPreviewDto {
  @ApiProperty({
    type: [PreviewItemDto],
    description: 'In the order they were asked for',
  })
  items!: PreviewItemDto[];

  @ApiProperty({
    type: OrderAmountsDto,
    nullable: true,
    description: 'Null: a ring has no price, or it cannot be delivered there',
  })
  amounts!: OrderAmountsDto | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 7.4,
    description: 'By road from the store. Null: collected at the store.',
  })
  distanceKm!: number | null;

  @ApiProperty({
    type: [CatalogIssueDto],
    description:
      'Everything that keeps this from being an order: those of the rings with `field` `itemIds[0]...` or `buyNow...`, `GUEST_PRESET_ONLY`, `ORDER_TOO_MANY_RINGS`, `DELIVERY_POINT_TOO_FAR`, `DELIVERY_POINT_OFF_ROAD`',
  })
  issues!: CatalogIssueDto[];

  @ApiProperty({ description: '`issues` is empty' })
  canOrder!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Stands for the engravings as they are shown here: send it with the order. Null: nothing is engraved, or `canOrder` is false.',
  })
  engravingToken!: string | null;

  @ApiProperty({
    description:
      'A fingerprint is still to be taken in the store: ask for `storeVisitAccepted`',
  })
  needsStoreVisit!: boolean;

  @ApiProperty({ format: 'date-time' })
  pricedAt!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-05',
    description:
      'When all the rings should be finished if the deposit is paid today. The day of delivery is chosen after that. Null: the days of a fingerprint start when the customer confirms its drawing, or a Custom ring has no quote.',
  })
  expectedCompletionDate!: string | null;

  @ApiProperty({
    example: 60,
    description:
      'Rings that are ready and that nobody pays for or takes in so many days: the store may cancel the order and keep the deposit. Show it, let the customer agree and send it as `acceptedUnclaimedDays`.',
  })
  unclaimedOrderDays!: number;
}

export class OrderEngravingDto extends EngravingContentDto {
  @ApiProperty({ format: 'uuid' })
  engravingId!: string;

  @ApiProperty({
    enum: RING_ENGRAVING_STATUSES,
    description:
      'WAITING_CONTENT: a fingerprint that is not drawn yet. WAITING_CONFIRM: the deposit confirms text and sound wave, the customer confirms a fingerprint after it.',
  })
  status!: RingEngravingStatus;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: 'The SVG for the machine. The link ends after ten minutes.',
  })
  artwork!: CatalogFileDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmedAt!: string | null;

  @ApiProperty({
    type: EngravingPlacementDto,
    nullable: true,
    description: 'CUSTOM only: a PRESET has it in the zone of its template',
  })
  placement!: EngravingPlacementDto | null;
}

export class OrderStoneDto {
  @ApiProperty({ example: 'MAIN' })
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 'CZ-RD-5' })
  sku!: string;

  @ApiProperty({ example: 'CZ tròn 5 mm' })
  name!: string;

  @ApiProperty({
    type: [StonePlacementDto],
    description:
      'CUSTOM: one per stone. Empty for a PRESET: the zones of its template say where they are',
  })
  placements!: StonePlacementDto[];
}

export class OrderRingDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1 })
  itemNo!: number;

  @ApiProperty({ enum: RING_ITEM_STATUSES })
  status!: RingItemStatus;

  @ApiProperty({ format: 'uuid' })
  designId!: string;

  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({
    example: 'Nhẫn solitaire',
    description: 'As it was ordered, whatever happens to the catalog',
  })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({ type: Number, nullable: true, example: 4.5 })
  weightG!: number | null;

  @ApiProperty({ type: CatalogFileDto, nullable: true, description: 'GLB' })
  model!: CatalogFileDto | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Of a PRESET, for its zones; null for a CUSTOM ring',
  })
  templateId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  materialId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '#E5C76B',
    description: 'The colour of the metal in 3D, as the catalog has it now',
  })
  materialColorHex!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1,
    description: 'CUSTOM: how much larger the model is drawn. Null: as it is',
  })
  glbScale!: number | null;

  @ApiProperty({ type: [OrderStoneDto] })
  stones!: OrderStoneDto[];

  @ApiProperty({
    type: [OrderEngravingDto],
    description: 'Empty after the order was cancelled before the deposit',
  })
  engravings!: OrderEngravingDto[];

  @ApiProperty({ example: 1380000 })
  priceVnd!: number;

  @ApiProperty({ type: [PriceEstimateLineDto] })
  priceLines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'CUSTOM: where the price comes from',
  })
  quoteId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  serialNo!: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-15',
    description:
      'When the ring should be finished. Custom: the day of the quote, or a later one the customer was told. Preset: the working days of the setting `preset_completion_days` after the deposit, or after the fingerprint was confirmed. Null before that.',
  })
  expectedCompletionDate!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null until the customer has the ring',
  })
  warrantyExpiresAt!: string | null;

  @ApiProperty({
    enum: RING_MEMORY_STATES,
    nullable: true,
    description:
      'Digital Memory. ON: it is in `GET /memory/cards` (`ring.ringItemId`). AVAILABLE: the customer can turn it on with `POST /orders/:orderId/items/:ringItemId/memory`. Null: no fingerprint or sound wave, the deposit is not paid, the order is cancelled, or the ring was given back.',
  })
  memoryState!: RingMemoryOfOrder | null;
}

export class OrderDeliveryAddressDto {
  @ApiProperty({ example: '1 Lê Lợi, Phường Sài Gòn, TP. Hồ Chí Minh' })
  address!: string;

  @ApiProperty({ example: 10.7731 })
  lat!: number;

  @ApiProperty({ example: 106.7031 })
  lng!: number;

  @ApiProperty({ type: String, nullable: true })
  note!: string | null;
}

/** One try to deliver an order. */
export class OrderDeliveryDto {
  @ApiProperty({ format: 'uuid' })
  deliveryId!: string;

  @ApiProperty({ format: 'date', example: '2027-01-16' })
  deliveryDate!: string;

  @ApiProperty({
    enum: DELIVERY_SHIFTS,
    description: 'What the customer chose. ALL_DAY: in one of the two.',
  })
  shift!: DeliveryShift;

  @ApiProperty({
    enum: DELIVERY_STATES,
    description:
      'PROPOSED: the store offers this day. HOLD: kept until `holdExpiresAt` for the customer to pay. Those that were cancelled are not listed.',
  })
  status!: DeliveryState;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'HOLD',
  })
  holdExpiresAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Half an hour around the time it is expected. Null until its trip is published.',
  })
  estimatedFrom!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  estimatedTo!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deliveredAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Không liên lạc được người nhận',
    description: 'FAILED, REJECTED',
  })
  failureReason!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'FAILED, REJECTED: when the rings were in the store again',
  })
  returnedAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'FAILED, REJECTED: when the store wrote down that the parcel is lost, instead of `returnedAt`',
  })
  lostAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'BOOKED: until then the customer can pick another day. Null when it is fixed.',
  })
  changeableUntil!: string | null;

  @ApiProperty({
    enum: DELIVERY_NEXT_STEPS,
    nullable: true,
    description:
      'After the last delivery failed. WAIT_FOR_RETURN: the rings are on their way back. STORE_DECIDES: the store checks them, or with `lostAt` decides whether they are made again. REWORK: a Jeweler works on them, or with `lostAt` makes them again. CHOOSE_DATE, COLLECT_AT_STORE: the customer.',
  })
  nextStep!: DeliveryNextStep | null;
}

export class DeliveryRequestDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ enum: DELIVERY_REQUEST_TYPES })
  requestType!: DeliveryRequestType;

  @ApiProperty({
    enum: DELIVERY_REQUEST_STATES,
    description:
      'PENDING: the store has not answered. PROPOSED: the store offers `delivery`; its status is HOLD when the customer accepted and has to pay. CONFIRMED: booked. REJECTED: see `replyNote`.',
  })
  status!: DeliveryRequestState;

  @ApiProperty({ type: String, nullable: true })
  customerNote!: string | null;

  @ApiProperty({
    type: OrderDeliveryAddressDto,
    nullable: true,
    description:
      'Where the customer wants the rings instead of the address of the order',
  })
  deliveryAddress!: OrderDeliveryAddressDto | null;

  @ApiProperty({
    type: OrderDeliveryDto,
    nullable: true,
    description: 'What the store offers, or booked',
  })
  delivery!: OrderDeliveryDto | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 90000,
    description: 'SUPPORT, with `delivery`: what the delivery costs',
  })
  feeVnd!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the store says, also with a proposal',
  })
  replyNote!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  repliedAt!: string | null;
}

/** What the buyer and the staff both see of an order. */
export class OrderFieldsDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ enum: ORDER_STATUSES })
  status!: OrderStatus;

  @ApiProperty({ enum: FULFILLMENT_METHODS })
  fulfillmentMethod!: FulfillmentMethod;

  @ApiProperty({ example: 'Lan Anh' })
  recipientName!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty({
    type: OrderDeliveryAddressDto,
    nullable: true,
    description: 'Null: collected at the store',
  })
  deliveryAddress!: OrderDeliveryAddressDto | null;

  @ApiProperty({ type: OrderAmountsDto })
  amounts!: OrderAmountsDto;

  @ApiProperty({
    enum: CUSTOMER_ACTIONS,
    isArray: true,
    description:
      'What the customer has to do now. CONFIRM_ENGRAVING: open the engravings of the rings, `GET /orders/:orderId/items/:ringItemId/engravings`. PAY_BALANCE: the rings are ready, `POST /orders/:orderId/payments`. ANSWER_DELIVERY_PROPOSAL: the store proposes a day, see `deliveryRequest`. COLLECT_AT_STORE: the rings wait in the store, `GET /orders/:orderId/pickup-code`; together with CHOOSE_DELIVERY_DATE the customer does one of the two.',
  })
  customerActions!: CustomerAction[];

  @ApiProperty({
    type: [OrderDeliveryDto],
    description: 'Newest first, without those that were cancelled',
  })
  deliveries!: OrderDeliveryDto[];

  @ApiProperty({
    type: DeliveryRequestDto,
    nullable: true,
    description:
      'What the customer asked the store for: the open request, or the last one that was answered. A day that is only proposed is here and not in `deliveries`.',
  })
  deliveryRequest!: DeliveryRequestDto | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Until then the customer can ask for the rings this afternoon, `POST /orders/:orderId/delivery-requests`. Null when that is not possible now.',
  })
  sameDayUntil!: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-16',
    description:
      'The store took this booked day back, and the customer has not picked another',
  })
  dayCancelledByStore!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 50000,
    description:
      'With COLLECT_AT_STORE: the delivery fee that goes back when the customer comes for the rings, because the store did not manage the delivery',
  })
  feeBackAtPickupVnd!: number | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-05',
    description:
      'When the ring that is finished last should be ready. Null while one of the rings has no day.',
  })
  expectedCompletionDate!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Quá hạn cọc' })
  cancelReason!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Lan Anh',
    description: 'COMPLETED: who received the rings',
  })
  receivedBy!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class OrderPickupCodeDto {
  @ApiProperty({
    example: '7K2M-9PABC-DEF23',
    description:
      'To draw as a QR code and to show as text. Whoever shows it at the store gets the rings.',
  })
  code!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class OrderDto extends OrderFieldsDto {
  @ApiProperty({ type: [OrderRingDto] })
  rings!: OrderRingDto[];

  @ApiProperty({ type: [OrderPaymentDto], description: 'Oldest first' })
  payments!: OrderPaymentDto[];

  @ApiProperty({
    type: [OrderShortageDto],
    description: 'Parts that are missing now, the oldest first',
  })
  shortages!: OrderShortageDto[];
}

export class PlacedOrderDto {
  @ApiProperty({ type: OrderDto })
  order!: OrderDto;

  @ApiProperty({ type: DepositDto })
  deposit!: DepositDto;
}

export class OrderListItemDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ enum: ORDER_STATUSES })
  status!: OrderStatus;

  @ApiProperty({ enum: FULFILLMENT_METHODS })
  fulfillmentMethod!: FulfillmentMethod;

  @ApiProperty({ example: 2 })
  ringCount!: number;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  firstRingName!: string;

  @ApiProperty({ example: 1420000 })
  totalVnd!: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Until when the open deposit can be paid',
  })
  depositExpiresAt!: string | null;

  @ApiProperty({
    enum: CUSTOMER_ACTIONS,
    isArray: true,
    description: 'What the customer has to do now, as in the order',
  })
  customerActions!: CustomerAction[];

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-16',
    description: 'The day that is booked, or on which the rings are on the way',
  })
  deliveryDate!: string | null;

  @ApiProperty({ enum: DELIVERY_SHIFTS, nullable: true })
  deliveryShift!: DeliveryShift | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class OrderTimelineEntryDto {
  @ApiProperty({ enum: ORDER_TIMELINE_CODES })
  code!: OrderTimelineCode;

  @ApiProperty({ format: 'date-time' })
  at!: string;
}
