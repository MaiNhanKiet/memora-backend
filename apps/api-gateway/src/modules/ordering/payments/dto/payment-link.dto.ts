import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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
