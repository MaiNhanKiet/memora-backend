import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AllocationResponseDto {
  @ApiProperty({ example: '66666666-6666-6666-6666-666666666666' })
  id!: string;

  @ApiProperty({ example: '77777777-7777-7777-7777-777777777777' })
  ringItemId!: string;

  @ApiPropertyOptional({ example: '11111111-1111-1111-1111-111111111111' })
  stockLotId?: string;

  @ApiPropertyOptional({ example: '44444444-4444-4444-4444-444444444444' })
  certifiedGemstoneId?: string;

  @ApiProperty({
    enum: ['HOLD', 'RESERVED', 'ALLOCATED', 'CONSUMED', 'RELEASED'],
    example: 'HOLD',
  })
  status!: string;

  @ApiProperty({ example: 1 })
  allocatedQuantity!: number;

  @ApiPropertyOptional({ example: '2026-11-14T09:00:00.000Z' })
  holdExpiresAt?: string;

  @ApiPropertyOptional({ example: '88888888-8888-8888-8888-888888888888' })
  productionAttemptId?: string;

  @ApiProperty({ example: '2026-11-14T08:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-11-14T08:00:00.000Z' })
  updatedAt!: string;
}

export class ExtendCertifiedGemstoneReservationResponseDto {
  @ApiProperty({ type: AllocationResponseDto })
  allocation!: AllocationResponseDto;

  @ApiProperty({ format: 'date-time' })
  maximumExpiresAt!: string;
}

export class InventoryAllocationListItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Order of the ring item' })
  orderId!: string;

  @ApiProperty({ enum: ['STOCK_LOT', 'CERTIFIED_GEMSTONE'] })
  kind!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  stockLotId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    enum: ['HOLD', 'RESERVED', 'ALLOCATED', 'CONSUMED', 'RELEASED'],
  })
  status!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Reservation expiry, when the allocation has one',
  })
  expiresAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  productionAttemptId?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
