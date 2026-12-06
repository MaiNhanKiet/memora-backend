import type { OrderPaymentAttentionReason } from '@app/contracts';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AdminOrderDetailsResponseDto } from '../../checkout-orders/dto';

export class AdminOrderPaymentAttentionResponseDto extends AdminOrderDetailsResponseDto {
  @ApiPropertyOptional({
    enum: [
      'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
      'P1_PAID_LATE',
      'P1_RECONCILIATION_REQUIRED',
      'PRODUCTION_LOCK_RETRY_EXHAUSTED',
    ],
  })
  declare attentionReason?: OrderPaymentAttentionReason;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
  })
  paymentAttentionTransactionIds?: string[];
}
