import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CATALOG_COLLECTION_CODES } from '@app/contracts';

export class TemplateGalleryImageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    example: 'https://cdn.memora.style/templates/<id>/gallery/<uuid>.jpg',
  })
  url!: string;

  @ApiProperty({ example: 0 })
  sortOrder!: number;

  @ApiProperty({ example: true })
  isPrimary!: boolean;
}

export class TemplateResponseDto {
  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'RT-CLASSIC-01' })
  templateCode!: string;

  @ApiProperty({ example: 'Classic Solitaire' })
  name!: string;

  @ApiProperty({ example: 'Timeless solitaire design with a clean profile' })
  description!: string;

  @ApiProperty({ example: 'WOMEN' })
  gender!: string;

  @ApiProperty({
    example: 'PLANE',
    description:
      'Engraving surface of the applied GLB (engraving spec read from ENGRAVE_SURFACE): PLANE, CYLINDER or UNROLLED_ARC; NONE when the template has no engraving surface.',
  })
  engraveSurfaceType!: string;

  @ApiProperty({ example: 'models/templates/rt-classic-01/v1.glb' })
  model3dAssetKey!: string;

  @ApiProperty({
    example: 'https://cdn.memora.style/models/templates/rt-classic-01/v1.glb',
  })
  glbUrl!: string;

  @ApiProperty({ example: '1.0' })
  mappingVersion!: string;

  @ApiProperty({ example: '' })
  defaultMaterialId!: string;

  @ApiProperty({
    example: 'ACTIVE',
    enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'],
    description:
      'PAUSED: published but hidden from the public catalog; resume to sell again.',
  })
  status!: string;

  @ApiProperty({ example: '2026-11-14T00:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-11-14T00:00:00.000Z' })
  updatedAt!: string;

  @ApiProperty({
    type: [TemplateGalleryImageResponseDto],
    description: 'Gallery sorted by sortOrder; url is the CDN URL of the asset',
  })
  galleryImages!: TemplateGalleryImageResponseDto[];

  @ApiProperty({
    example: 'a1b2c3d4e5f60718',
    description: 'Send back as expectedRevision when saving the gallery',
  })
  galleryRevision!: string;
}

export class AdminTemplateDetailResponseDto extends TemplateResponseDto {
  @ApiProperty({
    type: () => [TemplateVariantResponseDto],
    description: 'Variants of the template in every status',
  })
  variants!: TemplateVariantResponseDto[];
}

export class MaterialResponseDto {
  @ApiProperty({ example: 'm1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'YG-18K' })
  materialCode!: string;

  @ApiProperty({ example: 'Yellow Gold 18K' })
  name!: string;

  @ApiProperty({ example: 'GOLD' })
  metalType!: string;

  @ApiProperty({
    example: 75,
    description:
      'Legacy rounded purity (integer). Prefer purityPercent, which is the stored decimal value.',
  })
  purityKarat!: number;

  @ApiPropertyOptional({
    example: 58.5,
    description: 'Purity as stored, in percent (decimal, not rounded)',
  })
  purityPercent?: number;

  @ApiPropertyOptional({
    example: 'YELLOW',
    description: 'Material color as stored',
  })
  color?: string;

  @ApiProperty({ example: 15.58 })
  densityGCm3!: number;

  @ApiProperty({ example: 'ACTIVE' })
  status!: string;

  @ApiPropertyOptional({
    description:
      'Last update time of the material. Send it back as expectedUpdatedAt on PATCH /admin/catalog/materials/{materialId}.',
    example: '2026-12-07T08:00:00.000Z',
  })
  updatedAt?: string;
}

export class TemplateVariantResponseDto {
  @ApiProperty({ example: 'v1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  ringTemplateId!: string;

  @ApiProperty({ example: 'm1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  materialId!: string;

  @ApiProperty({ example: 12.0 })
  standardSize!: number;

  @ApiProperty({ example: 2.0, required: false })
  maxUpDelta?: number;

  @ApiProperty({ example: 1.5, required: false })
  maxDownDelta?: number;

  @ApiProperty({ example: 'COMPRESSION_STRETCH', required: false })
  resizeMethod?: string;

  @ApiProperty({ example: false })
  addedMetalAllowed!: boolean;

  @ApiProperty({ example: 1.8 })
  localWallThicknessMm!: number;

  @ApiProperty({ example: 1.4 })
  minRemainingWallThicknessMm!: number;

  @ApiProperty({ example: 0.4 })
  maxSafeEngravingDepthMm!: number;

  @ApiProperty({
    example: 'ACTIVE',
    enum: ['ACTIVE', 'INACTIVE'],
    description:
      'INACTIVE: selling stopped; the public catalog only shows ACTIVE variants.',
  })
  status!: string;

  @ApiPropertyOptional({
    description:
      'Last update time of the variant. Admin endpoints return it so it can be sent back as expectedUpdatedAt.',
    example: '2026-12-07T08:00:00.000Z',
  })
  updatedAt?: string;

  @ApiProperty({
    type: [String],
    enum: CATALOG_COLLECTION_CODES,
    description: 'Retail collections the variant is sold in; empty when none.',
    example: ['AURELIA'],
  })
  collectionCodes!: string[];

  @ApiPropertyOptional({
    description:
      'Whether the ring blank is currently sellable. Present on customer variant reads; omitted when not evaluated. Use it to grey out sold-out choices.',
    example: true,
  })
  inStock?: boolean;
}

export class CollectionSummaryResponseDto {
  @ApiProperty({ example: 'AURELIA', enum: CATALOG_COLLECTION_CODES })
  code!: string;

  @ApiProperty({ example: 'Aurelia' })
  name!: string;

  @ApiProperty({ example: 1 })
  sortOrder!: number;

  @ApiProperty({
    example: 4,
    description: 'Active templates with a sellable variant in the collection.',
  })
  templateCount!: number;

  @ApiProperty({
    example: 12,
    description: 'Sellable variants in the collection.',
  })
  variantCount!: number;
}

export class CollectionTemplateResponseDto {
  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  templateId!: string;

  @ApiProperty({ example: 'BAR' })
  templateCode!: string;

  @ApiProperty({ example: 'Bar Ring' })
  name!: string;

  @ApiProperty({
    type: [String],
    description:
      'Sellable variants of the template in this collection (variant and template ACTIVE).',
  })
  variantIds!: string[];
}

export class CollectionDetailResponseDto {
  @ApiProperty({ example: 'AURELIA', enum: CATALOG_COLLECTION_CODES })
  code!: string;

  @ApiProperty({ example: 'Aurelia' })
  name!: string;

  @ApiProperty({ example: 1 })
  sortOrder!: number;

  @ApiProperty({ type: [CollectionTemplateResponseDto] })
  templates!: CollectionTemplateResponseDto[];
}

export class GemstoneOptionResponseDto {
  @ApiProperty({ example: 'g1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'DIA-RD-050-VS1' })
  stoneCode!: string;

  @ApiProperty({ example: 'Natural Diamond Round 0.50ct' })
  name!: string;

  @ApiProperty({ example: 'DIAMOND' })
  stoneType!: string;

  @ApiProperty({ example: 'ROUND' })
  shape!: string;

  @ApiProperty({ example: 'F' })
  color!: string;

  @ApiProperty({ example: 'VS1' })
  clarity!: string;

  @ApiProperty({ example: 5.1 })
  dimensionLengthMm!: number;

  @ApiProperty({ example: 5.1 })
  dimensionWidthMm!: number;

  @ApiProperty({ example: true })
  isCertified!: boolean;

  @ApiProperty({ example: 'ACTIVE' })
  status!: string;

  @ApiPropertyOptional({
    description:
      'Whether an ordinary stone is currently sellable. Present only on template configuration options; omitted for certified stones (they have their own availability list).',
    example: true,
  })
  inStock?: boolean;
}

export class GemstoneSlotResponseDto {
  @ApiProperty({ example: 's1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  ringTemplateId!: string;

  @ApiProperty({ example: 1 })
  slotNumber!: number;

  @ApiProperty({ example: 'CENTER_STONE' })
  slotType!: string;

  @ApiProperty({ example: 'grp-uuid' })
  gemstoneGroupId!: string;

  @ApiProperty({ example: 'Stone_Center_Anchor' })
  anchorNodeName!: string;

  @ApiProperty({ example: true })
  isRequired!: boolean;
}

export class AnchorNodeDto {
  @ApiProperty({ example: 'Stone_Center_Anchor' })
  nodeName!: string;

  @ApiProperty({ example: 1, required: false })
  slotNumber?: number;

  @ApiProperty({ example: 'CENTER_STONE', required: false })
  slotType?: string;

  @ApiProperty({
    example: 'PLANE',
    required: false,
    description:
      'Engraving anchor only: PLANE, CYLINDER or UNROLLED_ARC, from the engraving spec recorded with the GLB.',
  })
  surfaceType?: string;
}

export class Template3DAssetsResponseDto {
  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  templateId!: string;

  @ApiProperty({ example: 'models/templates/rt-classic-01/v1.glb' })
  model3dAssetKey!: string;

  @ApiProperty({
    example: 'https://cdn.memora.style/models/templates/rt-classic-01/v1.glb',
  })
  glbUrl!: string;

  @ApiProperty({ example: '1.0' })
  mappingVersion!: string;

  @ApiProperty({ type: [AnchorNodeDto] })
  anchors!: AnchorNodeDto[];
}

export class VariantSlotOptionsDto {
  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiProperty({ format: 'uuid' })
  slotId!: string;

  @ApiProperty({ example: 1 })
  slotNumber!: number;

  @ApiProperty({ type: [String] })
  gemstoneOptionIds!: string[];

  @ApiPropertyOptional({
    description:
      'Revision of the (variant, gemstone group) option set. Send it back as expectedRevision on PUT /admin/catalog/compatibilities.',
    example: '3f2a9c1b7d4e8a60',
  })
  revision?: string;
}

export class TemplateConfigurationOptionsResponseDto {
  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  templateId!: string;

  @ApiProperty({ type: [MaterialResponseDto] })
  availableMaterials!: MaterialResponseDto[];

  @ApiProperty({ type: [TemplateVariantResponseDto] })
  availableVariants!: TemplateVariantResponseDto[];

  @ApiProperty({ type: [GemstoneSlotResponseDto] })
  gemstoneSlots!: GemstoneSlotResponseDto[];

  @ApiProperty({
    type: [String],
    example: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'],
  })
  allowedPersonalizationPackages!: string[];

  @ApiProperty({ type: [VariantSlotOptionsDto] })
  variantSlotOptions!: VariantSlotOptionsDto[];

  @ApiProperty({ type: [GemstoneOptionResponseDto] })
  gemstoneOptions!: GemstoneOptionResponseDto[];
}

export class ValidationErrorDto {
  @ApiProperty({ example: 'RESIZE_OUT_OF_BOUNDS' })
  code!: string;

  @ApiProperty({
    example: 'Target size 15.0 exceeds max up delta 2.0 for standard size 12.0',
  })
  message!: string;

  @ApiProperty({ example: 'targetSize' })
  field!: string;
}

export class ValidateConfigurationResponseDto {
  @ApiProperty({ example: true })
  isValid!: boolean;

  @ApiProperty({ type: [ValidationErrorDto] })
  validationErrors!: ValidationErrorDto[];

  @ApiProperty({ example: 'v1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  templateVariantId!: string;

  @ApiProperty({ example: 0.4 })
  safeEngravingDepthMm!: number;

  @ApiProperty({ example: 1.0 })
  resizeDelta!: number;

  @ApiProperty({ example: true })
  isResizeAllowed!: boolean;
}
