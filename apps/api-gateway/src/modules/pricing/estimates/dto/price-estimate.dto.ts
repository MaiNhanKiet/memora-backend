import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PRICE_LINE_KINDS,
  PRICED_ENGRAVING_TYPES,
  type PricedEngravingType,
  type PriceLineKind,
} from '@app/contracts';

export class PriceEstimateStoneDto {
  @ApiProperty({ example: 'MAIN', description: 'Stone group of the ring' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  gemstoneId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity!: number;
}

export class PriceEstimateEngravingDto {
  @ApiProperty({ example: 'INNER_BAND' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  zoneCode!: string;

  @ApiProperty({ enum: PRICED_ENGRAVING_TYPES })
  @IsIn(PRICED_ENGRAVING_TYPES)
  engravingType!: PricedEngravingType;
}

export class EstimatePriceBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringVariantId!: string;

  @ApiProperty({
    type: [PriceEstimateStoneDto],
    description: 'Empty for a ring without stones',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PriceEstimateStoneDto)
  stones!: PriceEstimateStoneDto[];

  @ApiPropertyOptional({ type: [PriceEstimateEngravingDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PriceEstimateEngravingDto)
  engravings?: PriceEstimateEngravingDto[];
}

export class PriceEstimateLineDto {
  @ApiProperty({ enum: PRICE_LINE_KINDS })
  kind!: PriceLineKind;

  @ApiProperty({ example: 'Bạc 925', description: 'Vietnamese, ready to show' })
  label!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Absent: an amount that is not in the price list, only in the estimate of an AI blank',
  })
  priceVersionId?: string;

  @ApiProperty({ example: 4, description: 'Grams for MATERIAL, else a count' })
  quantity!: number;

  @ApiPropertyOptional({ enum: ['GRAM'], description: 'Only for MATERIAL' })
  unit?: 'GRAM';

  @ApiProperty({ example: 100000 })
  unitPriceVnd!: number;

  @ApiProperty({ example: 400000 })
  subtotalVnd!: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only for GEMSTONE' })
  gemstoneId?: string;

  @ApiPropertyOptional({
    enum: PRICED_ENGRAVING_TYPES,
    description: 'Only for ENGRAVING',
  })
  engravingType?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['LEFT', 'RIGHT'],
    description: 'Only for GEMSTONE: every group this gemstone is in',
  })
  positionCodes?: string[];
}

export class PriceEstimateDto {
  @ApiProperty({ format: 'uuid' })
  ringVariantId!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'The prices are the ones in effect at this moment',
  })
  pricedAt!: string;

  @ApiProperty({ type: [PriceEstimateLineDto] })
  lines!: PriceEstimateLineDto[];

  @ApiProperty({ example: 1380000 })
  totalVnd!: number;
}
