import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class CreateQuoteLineItemDto {
  @ApiPropertyOptional({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  @IsOptional()
  @IsUUID('4')
  ringItemId?: string;

  @ApiProperty({
    example: 'RING_BLANK',
    description:
      'Catalog component for the ring. Use adjustmentAmount for separate adjustments.',
  })
  @IsString()
  @IsNotEmpty()
  componentType!: string;

  @ApiPropertyOptional({ example: '18K White Gold Setting 4.2g' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  quantity?: number;

  @ApiProperty({ example: 8500000 })
  @IsNumber()
  @Type(() => Number)
  unitAmount!: number;

  @ApiProperty({ example: 8500000 })
  @IsNumber()
  @Type(() => Number)
  lineAmount!: number;

  @ApiPropertyOptional({
    example: 'PRICE_VERSION',
    deprecated: true,
    description: 'Commerce assigns the verified price source.',
  })
  @IsOptional()
  @IsString()
  priceSourceType?: string;
}

export class CreateFinalQuoteBodyDto {
  @ApiPropertyOptional({
    deprecated: true,
    description: 'Commerce calculates the subtotal.',
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  subtotalAmount?: number;

  @ApiPropertyOptional({ example: 50000, default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  deliveryAmount?: number;

  @ApiPropertyOptional({ example: -500000, default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  adjustmentAmount?: number;

  @ApiPropertyOptional({
    deprecated: true,
    description: 'Commerce calculates the total.',
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  totalAmount?: number;

  @ApiPropertyOptional({ example: 'VND', default: 'VND' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: '2026-11-22T23:59:59.000Z' })
  @IsOptional()
  @IsString()
  validUntil?: string;

  @ApiProperty({ type: [CreateQuoteLineItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateQuoteLineItemDto)
  items!: CreateQuoteLineItemDto[];
}

export class UpdateQuoteLineItemDto {
  @ApiPropertyOptional({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @ApiPropertyOptional({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  @IsOptional()
  @IsUUID('4')
  ringItemId?: string;

  @ApiProperty({
    example: 'RING_BLANK',
    description:
      'Catalog component for the ring. Use adjustmentAmount for separate adjustments.',
  })
  @IsString()
  @IsNotEmpty()
  componentType!: string;

  @ApiPropertyOptional({ example: '18K White Gold Setting 4.2g' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  quantity?: number;

  @ApiProperty({ example: 8500000 })
  @IsNumber()
  @Type(() => Number)
  unitAmount!: number;

  @ApiProperty({ example: 8500000 })
  @IsNumber()
  @Type(() => Number)
  lineAmount!: number;

  @ApiPropertyOptional({
    example: 'PRICE_VERSION',
    deprecated: true,
    description: 'Commerce assigns the verified price source.',
  })
  @IsOptional()
  @IsString()
  priceSourceType?: string;
}

export class UpdateFinalQuoteBodyDto {
  @ApiPropertyOptional({
    deprecated: true,
    description: 'Commerce calculates the subtotal.',
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  subtotalAmount?: number;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  deliveryAmount?: number;

  @ApiPropertyOptional({ example: -500000 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  adjustmentAmount?: number;

  @ApiPropertyOptional({
    deprecated: true,
    description: 'Commerce calculates the total.',
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  totalAmount?: number;

  @ApiPropertyOptional({ example: '2026-11-22T23:59:59.000Z' })
  @IsOptional()
  @IsString()
  validUntil?: string;

  @ApiPropertyOptional({ type: [UpdateQuoteLineItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateQuoteLineItemDto)
  items?: UpdateQuoteLineItemDto[];
}
