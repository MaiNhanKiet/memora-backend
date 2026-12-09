import type {
  OrderPaymentAttentionReason,
  StockShortage,
} from '@app/contracts';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminOrderDetailsResponseDto } from '../../checkout-orders/dto';
import { AdminOrderRingItemDto } from './admin-order-ring-item.dto';

export class StockShortageDto implements StockShortage {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ring blank variant that has no free stock',
  })
  templateVariantId?: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    description: 'Ordinary gemstone options that have no free stock',
  })
  gemstoneOptionIds!: string[];
}

export class AdminOrderPaymentAttentionResponseDto extends AdminOrderDetailsResponseDto {
  @ApiProperty({
    type: [AdminOrderRingItemDto],
    description:
      'Ring items with their current version and finalQuoteBlocker (null when the ring item is ready for the Final Quote).',
  })
  items!: AdminOrderRingItemDto[];

  @ApiPropertyOptional({
    enum: [
      'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
      'P1_PAID_LATE',
      'P1_RECONCILIATION_REQUIRED',
      'PRODUCTION_LOCK_RETRY_EXHAUSTED',
      'STOCK_UNAVAILABLE',
    ],
  })
  declare attentionReason?: OrderPaymentAttentionReason;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
  })
  paymentAttentionTransactionIds?: string[];

  @ApiPropertyOptional({
    type: [StockShortageDto],
    description:
      'Items missing while attentionReason is STOCK_UNAVAILABLE; the Production Lock is not created until stock covers them.',
  })
  stockShortages?: StockShortageDto[];
}

export class RetryProductionLockResponseDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'PRODUCTION_AUTHORIZED' })
  status!: string;

  @ApiPropertyOptional({ enum: ['STOCK_UNAVAILABLE'] })
  attentionReason?: 'STOCK_UNAVAILABLE';

  @ApiPropertyOptional({ type: [StockShortageDto] })
  stockShortages?: StockShortageDto[];
}
