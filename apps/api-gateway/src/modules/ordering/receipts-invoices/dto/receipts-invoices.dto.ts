import { ApiProperty } from '@nestjs/swagger';
import {
  FULFILLMENT_METHODS,
  ORDER_DOCUMENT_TYPES,
  ORDER_PAYMENT_TYPES,
  ORDER_STATUSES,
  type FulfillmentMethod,
  type OrderDocumentType,
  type OrderPaymentType,
  type OrderStatus,
} from '@app/contracts';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';
import { OrderAmountsDto } from '../../checkout-orders/dto/orders.response.dto';

export class OrderDocumentDto {
  @ApiProperty({ format: 'uuid' })
  documentId!: string;

  @ApiProperty({ format: 'uuid' })
  paymentId!: string;

  @ApiProperty({
    enum: ORDER_DOCUMENT_TYPES,
    description: 'INVOICE: of the payment that left nothing to pay',
  })
  documentType!: OrderDocumentType;

  @ApiProperty({ format: 'date-time' })
  issuedAt!: string;

  @ApiProperty({ example: 'MEMORA-hoa-don-MEM7K2M9PAB.pdf' })
  fileName!: string;

  @ApiProperty({ example: 98304 })
  sizeBytes!: number;

  @ApiProperty({ description: 'Opens the PDF until `urlExpiresAt`' })
  url!: string;

  @ApiProperty({ format: 'date-time' })
  urlExpiresAt!: string;
}

export class InvoicePaymentDto {
  @ApiProperty({ format: 'uuid' })
  paymentId!: string;

  @ApiProperty({
    enum: ORDER_PAYMENT_TYPES,
    description: 'REFUND: money that went back to the customer',
  })
  paymentType!: OrderPaymentType;

  @ApiProperty({ example: 690000 })
  amountVnd!: number;

  @ApiProperty({ format: 'date-time' })
  paidAt!: string;
}

export class PaymentReceiptDto extends InvoicePaymentDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ example: 'Lan Anh' })
  buyerName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Tiền cọc đến sau khi đơn đã hết hạn',
    description: 'REFUND',
  })
  reason!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'VietinBank',
    description: 'REFUND through PayOS: where the money went',
  })
  bankName!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '4321',
    description: 'REFUND through PayOS',
  })
  accountLast4!: string | null;
}

export class InvoiceRingDto {
  @ApiProperty({ example: 1 })
  itemNo!: number;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({
    type: [String],
    example: ['TEXT'],
    description: 'TEXT, SOUNDWAVE, FINGERPRINT. Never what is engraved.',
  })
  engravingTypes!: string[];

  @ApiProperty({ example: 1200000 })
  priceVnd!: number;

  @ApiProperty({ type: [PriceEstimateLineDto] })
  priceLines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Once the ring is made',
  })
  serialNo!: string | null;
}

export class OrderInvoiceDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ enum: ORDER_STATUSES })
  orderStatus!: OrderStatus;

  @ApiProperty({ format: 'date-time' })
  orderedAt!: string;

  @ApiProperty({ example: 'Lan Anh' })
  buyerName!: string;

  @ApiProperty({ example: 'Lan Anh' })
  recipientName!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  recipientPhone!: string | null;

  @ApiProperty({ enum: FULFILLMENT_METHODS })
  fulfillmentMethod!: FulfillmentMethod;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1 Lê Lợi, Quận 1',
    description: 'DELIVERY',
  })
  deliveryAddress!: string | null;

  @ApiProperty({ type: [InvoiceRingDto] })
  rings!: InvoiceRingDto[];

  @ApiProperty({ type: OrderAmountsDto })
  amounts!: OrderAmountsDto;

  @ApiProperty({
    type: [InvoicePaymentDto],
    description: 'Those that succeeded, oldest first',
  })
  payments!: InvoicePaymentDto[];
}
