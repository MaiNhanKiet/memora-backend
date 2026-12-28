import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DESIGN_STATUSES,
  DESIGN_TYPES,
  ESTIMATE_WEIGHT_SOURCES,
  type DesignStatus,
  type DesignType,
  type EstimateWeightSource,
} from '@app/contracts';
import {
  CatalogFileDto,
  CatalogIssueDto,
} from '../../../catalog/shared/dto/catalog.response.dto';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';
import {
  DesignEngravingDto,
  StonePlacementDto,
} from '../../shared/dto/design-parts.response.dto';

export class DesignChangesDto {
  @ApiPropertyOptional({ example: 4 })
  bandWidthMm?: number;

  @ApiPropertyOptional({ example: 2 })
  bandThicknessMm?: number;

  @ApiPropertyOptional({ example: 10 })
  faceWidthMm?: number;
}

export class DesignStoneDto {
  @ApiProperty({ example: 'MAIN' })
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty({ example: 1, description: 'For one ring' })
  quantity!: number;

  @ApiProperty({
    type: [StonePlacementDto],
    description: 'Empty: in the slots of the blank',
  })
  placements!: StonePlacementDto[];

  @ApiProperty({ type: String, nullable: true })
  sku!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'CZ tròn 5 mm' })
  name!: string | null;
}

export class DesignRingDto {
  @ApiProperty({ description: 'SKU of the blank' })
  sku!: string;

  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({ example: 16.5 })
  innerDiameterMm!: number;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  coverImage!: CatalogFileDto | null;
}

export class DesignDto {
  @ApiProperty({ format: 'uuid' })
  designId!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Lá xanh' })
  name!: string | null;

  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({ enum: DESIGN_STATUSES })
  status!: DesignStatus;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  ringVariantId!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null: the one of the blank',
  })
  materialId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Vàng 18K',
    description: 'Of `materialId`',
  })
  materialName!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null: the one of the blank',
  })
  ringSizeId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '14',
    description: 'Of `ringSizeId`',
  })
  ringSizeCode!: string | null;

  @ApiProperty({
    type: DesignChangesDto,
    description: 'Only what differs from the blank',
  })
  changes!: DesignChangesDto;

  @ApiProperty({ type: Number, nullable: true, example: 0.92 })
  glbScale!: number | null;

  @ApiProperty({ type: [DesignStoneDto] })
  stones!: DesignStoneDto[];

  @ApiProperty({ type: [DesignEngravingDto] })
  engravings!: DesignEngravingDto[];

  @ApiProperty()
  memoryEnabled!: boolean;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description:
      'The blank made by AI. It is private: `url` is null, open it with `GET /assets/:assetId/url`.',
  })
  glb!: CatalogFileDto | null;

  @ApiProperty({
    type: DesignRingDto,
    nullable: true,
    description: 'The blank of `ringVariantId`',
  })
  ring!: DesignRingDto | null;

  @ApiProperty({
    type: [CatalogIssueDto],
    description:
      'What is missing or no longer sold. The cart (PRESET) and a quote request (CUSTOM) need an empty list.',
  })
  issues!: CatalogIssueDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class CustomRingEstimateDto {
  @ApiProperty({
    enum: ESTIMATE_WEIGHT_SOURCES,
    description:
      'PLAIN_VARIANT: the plain blank of the template. BASE_VARIANT: the blank as it is sold. AI_MINIMUM: the minimum the store set for a blank made by AI.',
  })
  weightSource!: EstimateWeightSource;

  @ApiProperty({ example: 5 })
  weightG!: number;

  @ApiProperty({ type: [PriceEstimateLineDto], description: 'Of one ring' })
  lines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1430000,
    description:
      '"Ước tính từ", never a promise. Null: a part has no price, see `missing`.',
  })
  totalVnd!: number | null;

  @ApiProperty({
    type: [CatalogIssueDto],
    description: 'The parts without a price. They never count as 0.',
  })
  missing!: CatalogIssueDto[];

  @ApiProperty({ format: 'date-time' })
  pricedAt!: string;
}
