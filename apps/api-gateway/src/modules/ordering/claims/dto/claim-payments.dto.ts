import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ClaimPaymentAttemptDto {
  @ApiProperty({ description: 'Payment transaction UUID' })
  transactionId!: string;

  @ApiProperty({ description: 'Service quote UUID this attempt pays' })
  quoteId!: string;

  @ApiProperty({
    description: 'Attempt status',
    enum: ['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED'],
    example: 'PENDING',
  })
  status!: string;

  @ApiProperty({
    description: 'Amount of this attempt in VND',
    example: 100000,
  })
  amount!: number;

  @ApiProperty({ description: 'When the attempt was created (ISO 8601)' })
  createdAt!: string;

  @ApiPropertyOptional({ description: 'Link expiry (ISO 8601)' })
  expiresAt?: string;

  @ApiPropertyOptional({
    description: 'When the payment succeeded (ISO 8601), only for SUCCEEDED',
  })
  paidAt?: string;

  @ApiPropertyOptional({
    description:
      'PayOS checkout URL. Present only while the attempt is PENDING and not expired.',
  })
  checkoutUrl?: string;
}

export class ListClaimPaymentsResponseDto {
  @ApiProperty({
    type: ClaimPaymentAttemptDto,
    isArray: true,
    description: 'Service-fee payment attempts of the claim, newest first',
  })
  payments!: ClaimPaymentAttemptDto[];
}
