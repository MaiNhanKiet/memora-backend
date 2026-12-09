import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class FinalQuotePreviewGemstoneDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1 })
  slotNumber!: number;

  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiProperty({ example: 'Moissanite 5mm' })
  optionName!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiPropertyOptional()
  certificateNumber?: string;
}

export class FinalQuotePreviewItemDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 'GEMSTONE' })
  componentType!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 1200000 })
  unitAmount!: number;

  @ApiProperty({ example: 1200000 })
  lineAmount!: number;

  @ApiProperty({ example: 'PRICE_VERSION' })
  priceSourceType!: string;

  @ApiPropertyOptional({
    type: FinalQuotePreviewGemstoneDto,
    description: 'GEMSTONE lines only: the stone and slot this line prices.',
  })
  gemstone?: FinalQuotePreviewGemstoneDto;
}

export class FinalQuotePreviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    type: [FinalQuotePreviewItemDto],
    description:
      'Catalog lines Commerce validates when the quote is created. Send them back unchanged as items[] of POST /admin/orders/{orderId}/quotes.',
  })
  items!: FinalQuotePreviewItemDto[];

  @ApiProperty({
    type: [FinalQuotePreviewItemDto],
    description:
      'Lines Commerce adds by itself when the quote is created (maintenance plans). Do not send them.',
  })
  maintenanceItems!: FinalQuotePreviewItemDto[];

  @ApiProperty({ example: 15500000 })
  subtotalAmount!: number;

  @ApiProperty({ example: 0 })
  deliveryAmount!: number;

  @ApiProperty({ example: 0 })
  adjustmentAmount!: number;

  @ApiProperty({ example: 15500000 })
  totalAmount!: number;
}
