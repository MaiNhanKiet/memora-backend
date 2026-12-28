import { ApiProperty } from '@nestjs/swagger';
import {
  GEMSTONE_ORIGINS,
  VARIANT_USAGES,
  type CatalogVariantUsage,
  type GemstoneOrigin,
} from '@app/contracts';
import type { JsonObject } from './catalog-fields';

const NO_PRICE = 'Null: no price is in effect. Never shown as 0.';

export class CatalogFileDto {
  @ApiProperty({ format: 'uuid' })
  assetId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The same link for an hour, so a browser can cache the file. Null: files cannot be read right now.',
  })
  url!: string | null;
}

export class CatalogIssueDto {
  @ApiProperty({ example: 'STONE_QUANTITY_INVALID' })
  code!: string;

  @ApiProperty({
    example: 'Vị trí MAIN cần đúng 1 viên đá, đang chọn 0',
    description: 'Vietnamese, ready to show',
  })
  message!: string;

  @ApiProperty({ type: String, nullable: true, example: 'stones' })
  field!: string | null;
}

export class CatalogMaterialRefDto {
  @ApiProperty({ format: 'uuid' })
  materialId!: string;

  @ApiProperty({ example: 'SILVER_925' })
  code!: string;

  @ApiProperty({ example: 'Bạc 925' })
  name!: string;

  @ApiProperty({ example: '#D8DBDE' })
  renderColorHex!: string;
}

export class CatalogMaterialDto extends CatalogMaterialRefDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { summary: 'Trắng sáng, nhẹ', durability: 3 },
    description:
      'Keys: `summary`, `durability` (1 to 5), `weight_feel`, `skin_tone_hint`, `care_note`. Hide the ones that are absent.',
  })
  displayInfo!: JsonObject;

  @ApiProperty({ type: Number, nullable: true, description: NO_PRICE })
  pricePerGramVnd!: number | null;
}

export class CatalogRingSizeDto {
  @ApiProperty({ format: 'uuid' })
  ringSizeId!: string;

  @ApiProperty({ example: '12' })
  code!: string;

  @ApiProperty({ example: 16.5 })
  innerDiameterMm!: number;
}

export class CatalogGemstoneTypeDto {
  @ApiProperty({ example: 'CZ' })
  code!: string;

  @ApiProperty({ example: 'CZ' })
  name!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { summary: 'Trong, sáng', hardness_mohs: '8–8.5', sparkle: 4 },
    description:
      'Keys: `summary`, `hardness_mohs`, `sparkle` (1 to 5), `skin_tone_hints` (by color), `care_note`. Hide the ones that are absent.',
  })
  displayInfo!: JsonObject;
}

export class CatalogGemstoneDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty({ example: 'CZ-R-1.5-W' })
  sku!: string;

  @ApiProperty({ example: 'CZ tròn trắng 1.5 ly' })
  name!: string;

  @ApiProperty({ example: 'CZ' })
  gemstoneType!: string;

  @ApiProperty({ enum: GEMSTONE_ORIGINS })
  origin!: GemstoneOrigin;

  @ApiProperty({ example: 'ROUND' })
  shape!: string;

  @ApiProperty({ example: 1.5 })
  lengthMm!: number;

  @ApiProperty({ example: 1.5 })
  widthMm!: number;

  @ApiProperty({ example: 0.9 })
  heightMm!: number;

  @ApiProperty({ example: 'WHITE' })
  color!: string;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  glb!: CatalogFileDto | null;

  @ApiProperty({ type: Number, nullable: true, description: NO_PRICE })
  unitPriceVnd!: number | null;

  @ApiProperty()
  inStock!: boolean;
}

export class CatalogVariantDto {
  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({ example: 'SOL-A-S925-12-STD' })
  sku!: string;

  @ApiProperty({
    enum: VARIANT_USAGES,
    description:
      '`CUSTOM`: a plain blank of a ring with stones, only a starting point for a Custom design',
  })
  usage!: CatalogVariantUsage;

  @ApiProperty({ type: CatalogMaterialRefDto })
  material!: CatalogMaterialRefDto;

  @ApiProperty({ type: CatalogRingSizeDto })
  ringSize!: CatalogRingSizeDto;

  @ApiProperty({ example: 3.5 })
  standardWeightG!: number;

  @ApiProperty({ example: 1, description: 'Every slot needs its stone' })
  stoneCount!: number;

  @ApiProperty({ type: CatalogFileDto })
  glb!: CatalogFileDto;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      '`zones`, `parameters`, `limits`, `stone_anchors`, `slot_base_mm`, `blocked_pairs`, `engraving_zones`',
  })
  geometrySpec!: JsonObject;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'By stone group, with the changes of this variant merged in',
  })
  stoneRules!: JsonObject;

  @ApiProperty({
    type: [CatalogFileDto],
    description: 'GLB files of engraving zones that are not in `glb`',
  })
  engravingFiles!: CatalogFileDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: `Material and labor, without stones and engraving. ${NO_PRICE}`,
  })
  blankPriceVnd!: number | null;

  @ApiProperty({ description: 'At least one blank is available' })
  inStock!: boolean;
}

export class CatalogTemplateDto {
  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({ example: 'SOL-A' })
  code!: string;

  @ApiProperty({ example: 'Solitaire A' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  coverImage!: CatalogFileDto | null;

  @ApiProperty({ enum: ['CLOSED', 'OPEN'] })
  ringType!: string;

  @ApiProperty()
  hasStones!: boolean;

  @ApiProperty()
  hasEngraving!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The cheapest complete ring: blank, labor and a stone in every slot. Null: none has all its prices.',
  })
  priceFromVnd!: number | null;

  @ApiProperty({
    description: 'A blank and all its stones are available',
  })
  inStock!: boolean;

  @ApiProperty({ type: [CatalogMaterialRefDto] })
  materials!: CatalogMaterialRefDto[];
}

export class CatalogTemplateDetailDto extends CatalogTemplateDto {
  @ApiProperty({ type: [CatalogFileDto] })
  gallery!: CatalogFileDto[];

  @ApiProperty({ type: CatalogFileDto })
  glb!: CatalogFileDto;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { ring_type: 'CLOSED', zones: { BAND: ['width_mm'] } },
  })
  geometrySchema!: JsonObject;

  @ApiProperty({ type: 'object', additionalProperties: true })
  stoneRules!: JsonObject;

  @ApiProperty({ type: [CatalogMaterialDto] })
  declare materials: CatalogMaterialDto[];

  @ApiProperty({ type: [CatalogRingSizeDto] })
  ringSizes!: CatalogRingSizeDto[];

  @ApiProperty({ type: [CatalogGemstoneTypeDto] })
  gemstoneTypes!: CatalogGemstoneTypeDto[];

  @ApiProperty({
    type: [CatalogGemstoneDto],
    description: 'Those that fit at least one stone group',
  })
  gemstones!: CatalogGemstoneDto[];
}
