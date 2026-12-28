import { ApiProperty } from '@nestjs/swagger';
import { DESIGN_TYPES, type DesignType } from '@app/contracts';
import {
  CatalogFileDto,
  CatalogIssueDto,
} from '../../../catalog/shared/dto/catalog.response.dto';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';
import { DesignEngravingDto } from '../../shared/dto/design-parts.response.dto';

const NO_PRICE =
  'Null: the ring cannot be made as chosen, a part has no price, or the quote has expired. `issues` says why.';

const NO_BLANK =
  'Null: a Custom ring that did not start from a blank of the catalog';

export class CartQuoteDto {
  @ApiProperty({ format: 'uuid' })
  quoteId!: string;

  @ApiProperty({ example: 'BG7K2M9P' })
  quoteCode!: string;

  @ApiProperty({ format: 'date-time' })
  validUntil!: string;
}

export class CartItemStoneDto {
  @ApiProperty({ example: 'MAIN' })
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty({ example: 1, description: 'For one ring' })
  quantity!: number;

  @ApiProperty({ type: String, nullable: true })
  sku!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'CZ tròn 5 mm' })
  name!: string | null;
}

export class CartItemDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Of a saved design: its `designId`',
  })
  itemId!: string;

  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({ type: String, nullable: true, example: 'Lá xanh' })
  designName!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: NO_BLANK,
  })
  ringVariantId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: `SKU of the blank. ${NO_BLANK}`,
  })
  sku!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: NO_BLANK,
  })
  templateId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Nhẫn solitaire',
    description: NO_BLANK,
  })
  templateName!: string | null;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({ example: 16.5 })
  innerDiameterMm!: number;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  coverImage!: CatalogFileDto | null;

  @ApiProperty({ type: [CartItemStoneDto] })
  stones!: CartItemStoneDto[];

  @ApiProperty({
    type: [DesignEngravingDto],
    description: 'Changed with `PATCH /designs/:designId`, not in the cart',
  })
  engravings!: DesignEngravingDto[];

  @ApiProperty({ description: 'With a Digital Memory' })
  memoryEnabled!: boolean;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1380000,
    description: `One ring: the prices in effect now, or the quote of a Custom ring. ${NO_PRICE}`,
  })
  unitPriceVnd!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 1380000 })
  subtotalVnd!: number | null;

  @ApiProperty({
    type: [PriceEstimateLineDto],
    description: 'The price of one ring',
  })
  priceLines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: [CatalogIssueDto],
    description:
      'Why the item cannot be ordered now; empty when it can. Codes of `POST /catalog/configurations/validate` and `POST /pricing/estimates`, of a design, `VARIANT_OUT_OF_STOCK`, `GEMSTONE_OUT_OF_STOCK` and `QUOTE_EXPIRED`.',
  })
  issues!: CatalogIssueDto[];

  @ApiProperty({
    type: CartQuoteDto,
    nullable: true,
    description: 'CUSTOM only: where the price comes from',
  })
  quote!: CartQuoteDto | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class CartDto {
  @ApiProperty({ type: [CartItemDto], description: 'Oldest first' })
  items!: CartItemDto[];

  @ApiProperty({
    example: 1380000,
    description: 'Of the items without `issues`. Delivery is not included.',
  })
  totalVnd!: number;

  @ApiProperty({
    description: 'There is an item, and no item has an issue',
  })
  canCheckout!: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'The prices are the ones in effect at this moment',
  })
  pricedAt!: string;
}
