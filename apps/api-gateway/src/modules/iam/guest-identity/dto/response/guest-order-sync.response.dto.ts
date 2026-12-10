import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  GUEST_ORDER_SYNC_STATUS,
  type GuestOrderSyncStatus,
} from '@app/contracts';

export class GuestOrderSyncStateDto {
  @ApiProperty({
    enum: Object.values(GUEST_ORDER_SYNC_STATUS),
    description:
      'PENDING: the account email has earlier guest orders that must be synced before buying.',
  })
  status!: GuestOrderSyncStatus;

  @ApiPropertyOptional({
    description:
      'Only when PENDING: number of orders of the guest identity. Omitted when the order service is unavailable.',
  })
  orderCount?: number;
}

export class GuestOrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Order code' })
  orderNo!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  totalAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ description: 'Number of rings in the order' })
  ringCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
