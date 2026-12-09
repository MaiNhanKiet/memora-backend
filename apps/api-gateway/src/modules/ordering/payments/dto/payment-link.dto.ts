import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { IsPaymentRedirectUrl } from '../payment-redirect-url';

export class CreateOrderPaymentLinkBodyDto {
  @ApiPropertyOptional({
    description:
      'Payment stage: DEPOSIT_P1, MILESTONE_P2, FINAL_P3, REDELIVERY_FEE (FULL_PAYMENT is no longer issued)',
    example: 'DEPOSIT_P1',
  })
  @IsOptional()
  @IsString()
  paymentStage?: string;

  @ApiProperty({
    format: 'uuid',
    description: 'ID of the quote shown to the customer for P1, P2 or P3.',
  })
  @IsUUID()
  expectedQuoteId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Delivery attempt ID for REDELIVERY_FEE',
  })
  @IsOptional()
  @IsUUID()
  deliveryId?: string;

  @ApiPropertyOptional({
    description:
      'Optional guard (VND): the amount due the client displayed. It is compared with the amount Commerce computes under the same lock that creates the PayOS attempt; when it differs the response is 409 with message AMOUNT_DUE_CHANGED:<currentAmountDue> and no link is created. The current amount due is 0 when nothing is payable (an order with no payable stage, or a claim already paid): sending a non-zero value then also returns AMOUNT_DUE_CHANGED:0. Omitted: current behaviour (no check).',
    example: 4500000,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  expectedAmountDue?: number;

  @ApiPropertyOptional({
    description:
      'Client return URL on successful redirect: an http(s) URL, or an app URI (for example memora://payment/result, no query or fragment) listed in MOBILE_REDIRECT_URIS. Any other scheme returns 400 PAYMENT_REDIRECT_URL_NOT_ALLOWED.',
    example: 'https://memora.vn/orders/order-123/success',
  })
  @IsOptional()
  @IsPaymentRedirectUrl()
  returnUrl?: string;

  @ApiPropertyOptional({
    description: 'Client cancel URL on cancellation; same rule as returnUrl.',
    example: 'https://memora.vn/orders/order-123/cancel',
  })
  @IsOptional()
  @IsPaymentRedirectUrl()
  cancelUrl?: string;
}

export class PaymentLinkResponseDto {
  @ApiProperty({ description: 'Payment Transaction UUID' })
  transactionId!: string;

  @ApiProperty({
    description: 'Unique integer orderCode for PayOS',
    example: 1715001234,
  })
  orderCode!: number | string;

  @ApiProperty({
    description: 'Hosted PayOS Checkout Web URL',
    example: 'https://pay.payos.vn/web/pl_123',
  })
  checkoutUrl!: string;

  @ApiProperty({ description: 'Raw VietQR string to render barcode/QR code' })
  qrCode!: string;

  @ApiProperty({
    description:
      'Amount of this payment attempt in VND, the value sent to PayOS. For a claim service fee or redelivery fee it equals amountDue.',
    example: 4500000,
  })
  amount!: number;

  @ApiPropertyOptional({
    description:
      'Remaining amount due in VND for a Claim service fee or redelivery fee (only returned for those stages).',
    example: 100000,
  })
  amountDue?: number;

  @ApiProperty({ description: 'Currency', example: 'VND' })
  currency!: string;

  @ApiProperty({
    description: 'Stage code: DEPOSIT_P1, MILESTONE_P2, FINAL_P3, SERVICE_FEE',
    example: 'DEPOSIT_P1',
  })
  paymentStage!: string;

  @ApiProperty({ description: 'Transaction status', example: 'PENDING' })
  status!: string;

  @ApiPropertyOptional({ description: 'Expiration ISO string' })
  expiresAt?: string;
}
