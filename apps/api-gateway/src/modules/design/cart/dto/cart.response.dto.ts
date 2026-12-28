import { ApiProperty } from '@nestjs/swagger';
import {
  CatalogFileDto,
  CatalogIssueDto,
} from '../../../catalog/shared/dto/catalog.response.dto';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';

const NO_PRICE =
  'Null: the ring cannot be made as chosen, or a part has no price. `issues` says why.';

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
  @ApiProperty({ format: 'uuid' })
  itemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringVariantId!: string;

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

  @ApiProperty({ type: [CartItemStoneDto] })
  stones!: CartItemStoneDto[];

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1380000,
    description: `One ring, with the prices in effect now. ${NO_PRICE}`,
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
      'Why the item cannot be ordered now; empty when it can. Codes of `POST /catalog/configurations/validate` and `POST /pricing/estimates`, `VARIANT_OUT_OF_STOCK` and `GEMSTONE_OUT_OF_STOCK`.',
  })
  issues!: CatalogIssueDto[];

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
