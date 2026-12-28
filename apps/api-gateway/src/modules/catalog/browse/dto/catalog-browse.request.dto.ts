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
  CATALOG_LIMITS,
  VARIANT_USAGES,
  type CatalogVariantUsage,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { IsSearch } from '../../shared/dto/catalog-fields';

export class CatalogPageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;
}

class RingChoiceQueryDto extends CatalogPageQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ringSizeId?: string;
}

export class ListCatalogTemplatesQueryDto extends RingChoiceQueryDto {
  @IsSearch('Part of the code or name')
  search?: string;
}

export class ListCatalogVariantsQueryDto extends RingChoiceQueryDto {
  @ApiPropertyOptional({ enum: VARIANT_USAGES })
  @IsOptional()
  @IsIn(VARIANT_USAGES)
  usage?: CatalogVariantUsage;
}

export class ListCatalogGemstonesQueryDto extends CatalogPageQueryDto {
  @ApiPropertyOptional({ example: 'CZ' })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  gemstoneType?: string;

  @ApiPropertyOptional({ example: 'ROUND' })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  shape?: string;

  @ApiPropertyOptional({ example: 'WHITE' })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  color?: string;

  @IsSearch('Part of the SKU or name')
  search?: string;
}

export class ConfigurationStoneDto {
  @ApiProperty({ example: 'MAIN', description: 'Stone group of the ring' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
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

export class ConfigurationEngravingDto {
  @ApiProperty({ example: 'INNER_BAND' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  zoneCode!: string;

  @ApiProperty({ example: 'TEXT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  engravingType!: string;
}

export class ValidateConfigurationBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringVariantId!: string;

  @ApiProperty({
    type: [ConfigurationStoneDto],
    description: 'Empty for a ring without stones',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ConfigurationStoneDto)
  stones!: ConfigurationStoneDto[];

  @ApiPropertyOptional({ type: [ConfigurationEngravingDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ConfigurationEngravingDto)
  engravings?: ConfigurationEngravingDto[];
}
