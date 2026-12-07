import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsUrl, IsUUID, Min } from 'class-validator';

export class CreateClaimPaymentLinkBodyDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Service quote shown to the customer',
  })
  @IsUUID()
  expectedQuoteId!: string;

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
    description: 'Client return URL on successful redirect',
    example: 'https://memora.vn/claims/claim-123/success',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  returnUrl?: string;

  @ApiPropertyOptional({
    description: 'Client cancel URL on cancellation',
    example: 'https://memora.vn/claims/claim-123/cancel',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  cancelUrl?: string;
}
