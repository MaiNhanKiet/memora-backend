import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CATALOG_CODE_PATTERN,
  CATALOG_LIMITS,
  CATALOG_SKU_PATTERN,
  GEMSTONE_ORIGINS,
  RENDER_COLOR_PATTERN,
  type GemstoneOrigin,
} from '@app/contracts';
import {
  CatalogChangeBodyDto,
  IsCatalogCode,
  IsCatalogName,
  IsMeasure,
  type JsonObject,
} from '../../shared/dto/catalog-fields';

const MATERIAL_INFO =
  'Keys, all optional: `summary`, `durability` (1 to 5), `weight_feel`, `skin_tone_hint`, `care_note`';
const TYPE_INFO =
  'Keys, all optional: `summary`, `hardness_mohs` (text), `sparkle` (1 to 5), `skin_tone_hints` (text by color), `care_note`';
const GLB =
  'A public MODEL_3D file from `POST /assets/uploads`. Null: no model.';

export class CreateCatalogMaterialBodyDto {
  @IsCatalogCode('SILVER_925')
  code!: string;

  @IsCatalogName('Bạc 925')
  name!: string;

  @ApiProperty({ example: '#D8DBDE' })
  @Matches(RENDER_COLOR_PATTERN)
  renderColorHex!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: MATERIAL_INFO,
    example: { summary: 'Trắng sáng, nhẹ', durability: 3 },
  })
  @IsOptional()
  @IsObject()
  displayInfo?: JsonObject;
}

export class UpdateCatalogMaterialBodyDto extends CatalogChangeBodyDto {
  @IsCatalogName('Bạc 925', { optional: true })
  name?: string;

  @ApiPropertyOptional({ example: '#D8DBDE' })
  @IsOptional()
  @Matches(RENDER_COLOR_PATTERN)
  renderColorHex?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: `The whole object. ${MATERIAL_INFO}`,
  })
  @IsOptional()
  @IsObject()
  displayInfo?: JsonObject;
}

export class CreateCatalogGemstoneBodyDto {
  @ApiProperty({
    example: 'CZ-R-1.5-W',
    maxLength: CATALOG_LIMITS.SKU_LENGTH,
    description: 'Upper case letters, digits, `.`, `-` and `_`. Never changes.',
  })
  @IsString()
  @MaxLength(CATALOG_LIMITS.SKU_LENGTH)
  @Matches(CATALOG_SKU_PATTERN)
  sku!: string;

  @IsCatalogName('CZ tròn trắng 1.5 ly')
  name!: string;

  @ApiProperty({ example: 'CZ', description: 'Code of a gemstone type' })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  gemstoneType!: string;

  @ApiProperty({ enum: GEMSTONE_ORIGINS })
  @IsIn(GEMSTONE_ORIGINS)
  origin!: GemstoneOrigin;

  @ApiProperty({
    example: 'ROUND',
    description: 'A ROUND stone has the same length and width',
  })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  shape!: string;

  @IsMeasure(1.5)
  lengthMm!: number;

  @IsMeasure(1.5)
  widthMm!: number;

  @IsMeasure(0.9)
  heightMm!: number;

  @ApiProperty({ example: 'WHITE' })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  color!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: GLB,
  })
  @IsOptional()
  @IsUUID()
  glbAssetId?: string | null;
}

export class UpdateCatalogGemstoneBodyDto extends CatalogChangeBodyDto {
  @IsCatalogName('CZ tròn trắng 1.5 ly', { optional: true })
  name?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: GLB,
  })
  @IsOptional()
  @IsUUID()
  glbAssetId?: string | null;
}

export class CreateCatalogGemstoneTypeBodyDto {
  @IsCatalogCode('CZ')
  code!: string;

  @IsCatalogName('CZ')
  name!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: TYPE_INFO,
    example: { summary: 'Trong, sáng', hardness_mohs: '8–8.5', sparkle: 4 },
  })
  @IsOptional()
  @IsObject()
  displayInfo?: JsonObject;
}

export class UpdateCatalogGemstoneTypeBodyDto extends CatalogChangeBodyDto {
  @IsCatalogName('CZ', { optional: true })
  name?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: `The whole object. ${TYPE_INFO}`,
  })
  @IsOptional()
  @IsObject()
  displayInfo?: JsonObject;
}

export class GemstoneTypeCodeParamDto {
  @ApiProperty({ example: 'CZ' })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  code!: string;
}
