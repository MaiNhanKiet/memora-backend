import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_PRICE_VND,
  PRICE_TARGET_TYPES,
  PRICE_TYPES,
  PRICE_VERSION_STATES,
  PRICED_ENGRAVING_TYPES,
  type PricedEngravingType,
  type PriceTargetType,
  type PriceType,
  type PriceVersionState,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export const PRICE_UNITS = [
  'VND_PER_GRAM',
  'VND_PER_RING',
  'VND_PER_STONE',
  'VND_PER_ENGRAVING',
] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

/** Without an offset the start of a price would depend on the time zone of the server. */
const WITH_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/;
const OFFSET_MESSAGE =
  'effectiveFrom must end with a time zone, for example +07:00 or Z';

export class ListPriceItemsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ enum: PRICE_TYPES })
  @IsOptional()
  @IsIn(PRICE_TYPES)
  priceType?: PriceType;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The labor fee of this template and those of its variants',
  })
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Part of the code, SKU or name of the target',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class CreatePriceItemBodyDto {
  @ApiProperty({ enum: PRICE_TYPES })
  @IsIn(PRICE_TYPES)
  priceType!: PriceType;

  @ApiPropertyOptional({ format: 'uuid', description: 'MATERIAL_PER_GRAM' })
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'TEMPLATE_LABOR_FEE' })
  @IsOptional()
  @IsUUID()
  ringTemplateId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'VARIANT_LABOR_FEE' })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'GEMSTONE_UNIT' })
  @IsOptional()
  @IsUUID()
  gemstoneId?: string;

  @ApiPropertyOptional({
    enum: PRICED_ENGRAVING_TYPES,
    description: 'ENGRAVING_FEE',
  })
  @IsOptional()
  @IsIn(PRICED_ENGRAVING_TYPES)
  engravingType?: PricedEngravingType;

  @ApiPropertyOptional({
    example: 100000,
    minimum: 0,
    maximum: MAX_PRICE_VND,
    description: 'The first price. Leave it out to add the price later.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_VND)
  amountVnd?: number;

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-12-29T00:00:00+07:00',
    description: 'Start of the first price, with a time zone. Default: now.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET, { message: OFFSET_MESSAGE })
  effectiveFrom?: string;
}

export class ListPriceVersionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  priceItemId!: string;
}

export class CreatePriceVersionBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  priceItemId!: string;

  @ApiProperty({ example: 110000, minimum: 0, maximum: MAX_PRICE_VND })
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_VND)
  amountVnd!: number;

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-12-29T00:00:00+07:00',
    description:
      'Start of the price, with a time zone. Default: now. Not in the past (up to one minute counts as now).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET, { message: OFFSET_MESSAGE })
  effectiveFrom?: string;
}

export class PriceTargetDto {
  @ApiProperty({ enum: PRICE_TARGET_TYPES })
  type!: PriceTargetType;

  @ApiPropertyOptional({ format: 'uuid', description: 'Not for ENGRAVING' })
  id?: string;

  @ApiProperty({
    example: 'S925',
    description: 'Code of the material or template, SKU, or engraving type',
  })
  code!: string;

  @ApiProperty({ example: 'Bạc 925' })
  name!: string;
}

export class PricePeriodDto {
  @ApiProperty({ format: 'uuid' })
  priceVersionId!: string;

  @ApiProperty({ example: 100000 })
  amountVnd!: number;

  @ApiProperty({ format: 'date-time' })
  effectiveFrom!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'The price is no longer in effect at this moment. null: no end',
  })
  effectiveTo!: string | null;
}

export class PriceItemDto {
  @ApiProperty({ format: 'uuid' })
  priceItemId!: string;

  @ApiProperty({ enum: PRICE_TYPES })
  priceType!: PriceType;

  @ApiProperty({ type: PriceTargetDto })
  target!: PriceTargetDto;

  @ApiProperty({ enum: PRICE_UNITS })
  unit!: PriceUnit;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({
    type: PricePeriodDto,
    nullable: true,
    description: 'null: no price in effect, so what needs it cannot be ordered',
  })
  currentPrice!: PricePeriodDto | null;

  @ApiProperty({
    type: PricePeriodDto,
    nullable: true,
    description: 'The first scheduled price',
  })
  nextPrice!: PricePeriodDto | null;
}

export class PriceVersionAuthorDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName!: string;
}

export class PriceVersionDto extends PricePeriodDto {
  @ApiProperty({ format: 'uuid' })
  priceItemId!: string;

  @ApiProperty({ enum: PRICE_VERSION_STATES })
  state!: PriceVersionState;

  @ApiProperty({ type: PriceVersionAuthorDto })
  createdBy!: PriceVersionAuthorDto;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
