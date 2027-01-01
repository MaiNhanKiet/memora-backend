import { ApiProperty } from '@nestjs/swagger';
import {
  GEMSTONE_ORIGINS,
  SHORTAGE_CHOICES,
  STOCK_LOT_KINDS,
  type GemstoneOrigin,
  type ShortageChoice,
  type StockLotKind,
} from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

/** What the Manager answered and what the customer chose. */
class ShortageStateDto {
  @ApiProperty({ format: 'uuid' })
  shortageId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1, description: 'Which ring of the order' })
  itemNo!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MAIN',
    description: 'GEMSTONE',
  })
  positionCode!: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-15',
    description:
      'When the part is expected. Null without `unavailable`: the Manager did not answer yet.',
  })
  expectedAt!: string | null;

  @ApiProperty({ description: 'The part cannot be bought any more' })
  unavailable!: boolean;

  @ApiProperty({ type: String, nullable: true })
  managerNote!: string | null;

  @ApiProperty({
    enum: SHORTAGE_CHOICES,
    nullable: true,
    description: 'Null: not decided, or asked again after a worse answer',
  })
  customerChoice!: ShortageChoice | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** A part of a ring that is missing now, as the customer sees it. */
export class OrderShortageDto extends ShortageStateDto {
  @ApiProperty({ enum: STOCK_LOT_KINDS })
  kind!: StockLotKind;

  @ApiProperty({ example: 'CZ tròn 5 mm' })
  name!: string;

  @ApiProperty({
    enum: SHORTAGE_CHOICES,
    isArray: true,
    description:
      'What the customer can choose now. SUBSTITUTE only while there is another stone.',
  })
  choices!: ShortageChoice[];
}

export class AdminOrderShortageDto extends OrderShortageDto {
  @ApiProperty({ example: 1, description: 'Pieces that are still to be found' })
  missingQuantity!: number;
}

export class MissingRingPartDto extends ShortageStateDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ example: 1 })
  missingQuantity!: number;

  @ApiProperty({
    format: 'date-time',
    description:
      'The earliest gets the part first. For a ring that is made again: when that was agreed.',
  })
  depositPaidAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  chosenAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The after-sales claim the ring is made again for. The customer has nothing to choose then.',
  })
  claimId!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'BH7K2M9PAB' })
  claimCode!: string | null;
}

export class MissingPartDto {
  @ApiProperty({ enum: STOCK_LOT_KINDS })
  kind!: StockLotKind;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  ringVariantId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  gemstoneId!: string | null;

  @ApiProperty({ example: 'CZ-RD-5' })
  sku!: string;

  @ApiProperty({ example: 'CZ tròn 5 mm' })
  name!: string;

  @ApiProperty({ example: 3, description: 'How many have to be bought' })
  totalMissing!: number;

  @ApiProperty({
    type: [MissingRingPartDto],
    description: 'All of them, the earliest deposit first',
  })
  shortages!: MissingRingPartDto[];
}

export class SubstituteStoneDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty({ example: 'CZ-RD-5-P' })
  sku!: string;

  @ApiProperty({ example: 'CZ tròn hồng 5 mm' })
  name!: string;

  @ApiProperty({ example: 'CZ' })
  gemstoneType!: string;

  @ApiProperty({ enum: GEMSTONE_ORIGINS })
  origin!: GemstoneOrigin;

  @ApiProperty({ example: 'ROUND' })
  shape!: string;

  @ApiProperty({ example: 5 })
  lengthMm!: number;

  @ApiProperty({ example: 5 })
  widthMm!: number;

  @ApiProperty({ example: 'PINK' })
  color!: string;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: 'GLB: the catalog has no picture of a stone',
  })
  model!: CatalogFileDto | null;

  @ApiProperty({
    example: -50000,
    description: '0 or less: a dearer stone costs the customer nothing',
  })
  priceDifferenceVnd!: number;

  @ApiProperty({
    example: 1150001,
    description: 'Of the ring with this stone: send it as `expectedPriceVnd`',
  })
  ringPriceVnd!: number;
}
