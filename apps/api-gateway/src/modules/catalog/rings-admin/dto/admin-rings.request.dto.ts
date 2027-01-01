import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CATALOG_LIMITS, CATALOG_SKU_PATTERN } from '@app/contracts';
import { CatalogPageQueryDto } from '../../browse/dto/catalog-browse.request.dto';
import {
  CatalogChangeBodyDto,
  IsCatalogCode,
  IsCatalogName,
  IsMeasure,
  IsSearch,
  type JsonObject,
} from '../../shared/dto/catalog-fields';

const GALLERY =
  'Public images from `POST /assets/uploads`, in order. The first one is the cover.';
const GLB = 'A public MODEL_3D file from `POST /assets/uploads`';
const SCHEMA =
  '`{ ring_type: "CLOSED"|"OPEN", zones: { CODE: [names] }, parameters?: [names] }`';
const RULES =
  '`{}` for a ring without stones, else by group: `allowed_stone_types`, `allowed_shapes`, `min_quantity`, `max_quantity`, `min_diameter_mm`, `max_diameter_mm` (ROUND), `min_length_mm`, `max_length_mm`, `min_width_mm`, `max_width_mm` (other shapes), `default_stone_type?`';
const SPEC =
  '`zones` with the measures of the schema (plus `weight_g`), `parameters`, `limits`, `stone_anchors`, `slot_base_mm`, `blocked_pairs`, `engraving_zones`. Every node must be in the GLB.';
const OVERRIDE =
  'Only the groups and fields that differ from the template. Null: the rules of the template.';

const EXAMPLE_SPEC = {
  zones: { BAND: { width_mm: 3, thickness_mm: 1.8 } },
  stone_anchors: { MAIN: ['GEM_SLOT_MAIN'] },
};

export class ListAdminCatalogTemplatesQueryDto extends CatalogPageQueryDto {
  @IsSearch('Part of the code or name')
  search?: string;

  @ApiPropertyOptional({
    type: Boolean,
    description: '`true`: on sale, `false`: not published',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCatalogTemplateBodyDto {
  @IsCatalogCode('SOL-A')
  code!: string;

  @IsCatalogName('Solitaire A')
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CATALOG_LIMITS.DESCRIPTION_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_LIMITS.DESCRIPTION_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({ type: [String], description: GALLERY })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CATALOG_LIMITS.GALLERY_IMAGES)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  galleryAssetIds?: string[];

  @ApiProperty({ format: 'uuid', description: GLB })
  @IsUUID()
  glbAssetId!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: SCHEMA,
    example: {
      ring_type: 'CLOSED',
      zones: { BAND: ['width_mm', 'thickness_mm'] },
    },
  })
  @IsObject()
  geometrySchema!: JsonObject;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: RULES,
    example: {
      MAIN: {
        allowed_stone_types: ['CZ', 'MOISSANITE'],
        allowed_shapes: ['ROUND'],
        min_quantity: 1,
        max_quantity: 1,
        min_diameter_mm: 4.5,
        max_diameter_mm: 5.5,
      },
    },
  })
  @IsObject()
  stoneRules!: JsonObject;
}

export class UpdateCatalogTemplateBodyDto extends CatalogChangeBodyDto {
  @ApiPropertyOptional({
    description:
      '`true` publishes: everything that is missing comes back in `details`. `false` takes the ring off sale.',
  })
  declare isActive?: boolean;

  @IsCatalogName('Solitaire A', { optional: true })
  name?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CATALOG_LIMITS.DESCRIPTION_LENGTH,
    description: 'Null: remove it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_LIMITS.DESCRIPTION_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description: `The whole gallery. ${GALLERY}`,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CATALOG_LIMITS.GALLERY_IMAGES)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  galleryAssetIds?: string[];

  @ApiPropertyOptional({ format: 'uuid', description: GLB })
  @IsOptional()
  @IsUUID()
  glbAssetId?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: SCHEMA,
  })
  @IsOptional()
  @IsObject()
  geometrySchema?: JsonObject;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: RULES,
  })
  @IsOptional()
  @IsObject()
  stoneRules?: JsonObject;
}

export class CatalogVariantDraftDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  materialId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringSizeId!: string;

  @ApiProperty({
    example: 'SOL-A-S925-12-STD',
    maxLength: CATALOG_LIMITS.SKU_LENGTH,
    description: 'Upper case letters, digits, `.`, `-` and `_`. Never changes.',
  })
  @IsString()
  @MaxLength(CATALOG_LIMITS.SKU_LENGTH)
  @Matches(CATALOG_SKU_PATTERN)
  sku!: string;

  @IsMeasure(3.5)
  standardWeightG!: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: `${GLB}. Null: the file of the template.`,
  })
  @IsOptional()
  @IsUUID()
  glbAssetId?: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: SPEC,
    example: EXAMPLE_SPEC,
  })
  @IsObject()
  geometrySpec!: JsonObject;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: OVERRIDE,
  })
  @IsOptional()
  @IsObject()
  stoneRulesOverride?: JsonObject | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCatalogVariantsBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  templateId!: string;

  @ApiProperty({
    type: [CatalogVariantDraftDto],
    minItems: 1,
    maxItems: CATALOG_LIMITS.VARIANTS_PER_CALL,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CATALOG_LIMITS.VARIANTS_PER_CALL)
  @ValidateNested({ each: true })
  @Type(() => CatalogVariantDraftDto)
  variants!: CatalogVariantDraftDto[];
}

export class UpdateCatalogVariantBodyDto extends CatalogChangeBodyDto {
  @IsMeasure(3.5, { optional: true })
  standardWeightG?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: `${GLB}. Null: the file of the template.`,
  })
  @IsOptional()
  @IsUUID()
  glbAssetId?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: SPEC,
    example: EXAMPLE_SPEC,
  })
  @IsOptional()
  @IsObject()
  geometrySpec?: JsonObject;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: OVERRIDE,
  })
  @IsOptional()
  @IsObject()
  stoneRulesOverride?: JsonObject | null;
}
