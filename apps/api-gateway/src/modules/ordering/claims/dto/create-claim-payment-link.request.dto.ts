import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { IsPaymentRedirectUrl } from '../../payments/payment-redirect-url';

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
    description:
      'Client return URL on successful redirect: an http(s) URL, or an app URI (for example memora://payment/result, no query or fragment) listed in MOBILE_REDIRECT_URIS. Any other scheme returns 400 PAYMENT_REDIRECT_URL_NOT_ALLOWED.',
    example: 'https://memora.vn/claims/claim-123/success',
  })
  @IsOptional()
  @IsPaymentRedirectUrl()
  returnUrl?: string;

  @ApiPropertyOptional({
    description: 'Client cancel URL on cancellation; same rule as returnUrl.',
    example: 'https://memora.vn/claims/claim-123/cancel',
  })
  @IsOptional()
  @IsPaymentRedirectUrl()
  cancelUrl?: string;
}
