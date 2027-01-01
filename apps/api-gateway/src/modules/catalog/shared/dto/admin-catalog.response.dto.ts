import { ApiProperty, IntersectionType, OmitType } from '@nestjs/swagger';
import type { JsonObject } from './catalog-fields';
import {
  CatalogGemstoneDto,
  CatalogGemstoneTypeDto,
  CatalogIssueDto,
  CatalogMaterialDto,
  CatalogTemplateDetailDto,
  CatalogTemplateDto,
  CatalogVariantDto,
} from './catalog.response.dto';

export class CatalogRowStateDto {
  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Send it back in `expectedUpdatedAt`',
  })
  updatedAt!: string;
}

export class AdminCatalogMaterialDto extends IntersectionType(
  CatalogMaterialDto,
  CatalogRowStateDto,
) {}

export class AdminCatalogGemstoneTypeDto extends IntersectionType(
  CatalogGemstoneTypeDto,
  CatalogRowStateDto,
) {}

export class AdminCatalogGemstoneDto extends IntersectionType(
  CatalogGemstoneDto,
  CatalogRowStateDto,
) {
  @ApiProperty({ example: 120 })
  quantityAvailable!: number;
}

export class AdminCatalogVariantDto extends IntersectionType(
  CatalogVariantDto,
  CatalogRowStateDto,
) {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Null: the rules of the template',
  })
  stoneRulesOverride!: JsonObject | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null: the file of the template',
  })
  glbAssetId!: string | null;

  @ApiProperty({
    enum: ['VARIANT', 'TEMPLATE'],
    nullable: true,
    description: 'Whose labor price is in effect. Null: none.',
  })
  laborSource!: 'VARIANT' | 'TEMPLATE' | null;

  @ApiProperty({ example: 4 })
  quantityAvailable!: number;
}

export class AdminCatalogTemplateDto extends IntersectionType(
  CatalogTemplateDto,
  CatalogRowStateDto,
) {
  @ApiProperty({ description: 'Also the variants that are switched off' })
  variantCount!: number;
}

export class AdminCatalogTemplateDetailDto extends IntersectionType(
  OmitType(CatalogTemplateDetailDto, [
    'materials',
    'gemstoneTypes',
    'gemstones',
  ]),
  CatalogRowStateDto,
) {
  @ApiProperty()
  variantCount!: number;

  @ApiProperty({ type: [AdminCatalogMaterialDto] })
  materials!: AdminCatalogMaterialDto[];

  @ApiProperty({ type: [AdminCatalogGemstoneTypeDto] })
  gemstoneTypes!: AdminCatalogGemstoneTypeDto[];

  @ApiProperty({ type: [AdminCatalogGemstoneDto] })
  gemstones!: AdminCatalogGemstoneDto[];

  @ApiProperty({
    type: [AdminCatalogVariantDto],
    description: 'Every variant, also the ones that are switched off',
  })
  variants!: AdminCatalogVariantDto[];

  @ApiProperty({
    type: [CatalogIssueDto],
    description:
      'What is missing before `isActive: true` is accepted. Empty: it can be published.',
  })
  publishIssues!: CatalogIssueDto[];
}
