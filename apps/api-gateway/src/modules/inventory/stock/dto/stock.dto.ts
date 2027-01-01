import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import {
  STOCK_LIMITS,
  STOCK_LOT_KINDS,
  STOCK_LOT_STATUSES,
  STOCK_MOVEMENT_TYPES,
  type StockLotKind,
  type StockLotStatus,
  type StockMovementType,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

const { REASON_MIN_LENGTH, REASON_MAX_LENGTH } = STOCK_LIMITS;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class StockLotParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  lotId!: string;
}

export class ListStockLotsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ enum: STOCK_LOT_KINDS })
  @IsOptional()
  @IsIn(STOCK_LOT_KINDS)
  kind?: StockLotKind;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gemstoneId?: string;

  @ApiPropertyOptional({ enum: STOCK_LOT_STATUSES })
  @IsOptional()
  @IsIn(STOCK_LOT_STATUSES)
  status?: StockLotStatus;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Part of the lot code or SKU',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ReceiveStockLotBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A blank. Send this or gemstoneId, not both.',
  })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'A gemstone' })
  @IsOptional()
  @IsUUID()
  gemstoneId?: string;

  @ApiProperty({ example: 10, minimum: 1, maximum: STOCK_LIMITS.QUANTITY })
  @IsInt()
  @Min(1)
  @Max(STOCK_LIMITS.QUANTITY)
  quantity!: number;

  @ApiPropertyOptional({
    example: 'SOL-A-S925-13-STD-2612-01',
    maxLength: STOCK_LIMITS.LOT_CODE_LENGTH,
    description:
      'Default: `<SKU>-<YYMM>-<NN>`, the next free number of the month of receipt',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(STOCK_LIMITS.LOT_CODE_LENGTH)
  lotCode?: string;

  @ApiPropertyOptional({
    example: 550000,
    minimum: 0,
    description: 'What one piece cost to buy, not its selling price',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(STOCK_LIMITS.UNIT_COST_VND)
  unitCostVnd?: number;

  @ApiPropertyOptional({
    example: 'Xưởng A',
    maxLength: STOCK_LIMITS.SUPPLIER_NAME_LENGTH,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(STOCK_LIMITS.SUPPLIER_NAME_LENGTH)
  supplierName?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Default: now. Not in the future. Oldest lots are used first.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  receivedAt?: string;
}

export class BlockStockLotBodyDto {
  @ApiProperty({
    example: 'Nghi lỗi cả lô, chờ kiểm tra',
    minLength: REASON_MIN_LENGTH,
    maxLength: REASON_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @Length(REASON_MIN_LENGTH, REASON_MAX_LENGTH)
  reason!: string;
}

export class UnblockStockLotBodyDto {
  @ApiPropertyOptional({
    example: 'Đã kiểm tra, lô đạt',
    minLength: REASON_MIN_LENGTH,
    maxLength: REASON_MAX_LENGTH,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(REASON_MIN_LENGTH, REASON_MAX_LENGTH)
  reason?: string;
}

export class ListStockMovementsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  lotId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gemstoneId?: string;

  @ApiPropertyOptional({ enum: STOCK_MOVEMENT_TYPES })
  @IsOptional()
  @IsIn(STOCK_MOVEMENT_TYPES)
  movementType?: StockMovementType;

  @ApiPropertyOptional({
    description: 'From this moment (ISO 8601), inclusive',
    example: '2026-12-01T00:00:00+07:00',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  fromDate?: string;

  @ApiPropertyOptional({
    description: 'Up to this moment (ISO 8601), inclusive',
    example: '2026-12-31T23:59:59+07:00',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  toDate?: string;
}

export class AdjustStockBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  lotId!: string;

  @ApiProperty({
    example: -1,
    description:
      'Pieces to add (positive) or take away (negative), not the new quantity',
  })
  @IsInt()
  @NotEquals(0)
  @Min(-STOCK_LIMITS.QUANTITY)
  @Max(STOCK_LIMITS.QUANTITY)
  quantityChange!: number;

  @ApiProperty({
    example: 'Mất khi kiểm kê',
    minLength: REASON_MIN_LENGTH,
    maxLength: REASON_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @Length(REASON_MIN_LENGTH, REASON_MAX_LENGTH)
  reason!: string;
}

export class StockLotDto {
  @ApiProperty({ format: 'uuid' })
  lotId!: string;

  @ApiProperty({ example: 'SOL-A-S925-13-STD-2612-01' })
  lotCode!: string;

  @ApiProperty({ enum: STOCK_LOT_KINDS })
  kind!: StockLotKind;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only for BLANK' })
  ringVariantId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only for GEMSTONE' })
  gemstoneId?: string;

  @ApiProperty({ example: 'SOL-A-S925-13-STD' })
  sku!: string;

  @ApiProperty({ example: 'Solitaire A, Bạc 925, size 13' })
  name!: string;

  @ApiProperty({ example: 5, description: 'Reserved pieces included' })
  quantityOnHand!: number;

  @ApiProperty({ example: 2 })
  quantityReserved!: number;

  @ApiProperty({
    example: 3,
    description: 'On hand minus reserved. A BLOCKED lot gives nothing out.',
  })
  quantityAvailable!: number;

  @ApiProperty({ type: Number, nullable: true, example: 550000 })
  unitCostVnd!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Xưởng A' })
  supplierName!: string | null;

  @ApiProperty({ enum: STOCK_LOT_STATUSES })
  status!: StockLotStatus;

  @ApiProperty({ format: 'date-time' })
  receivedAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class StockMovementPerformerDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName!: string;
}

export class StockMovementDto {
  @ApiProperty({ format: 'uuid' })
  movementId!: string;

  @ApiProperty({ format: 'uuid' })
  lotId!: string;

  @ApiProperty({ example: 'SOL-A-S925-13-STD-2612-01' })
  lotCode!: string;

  @ApiProperty({ example: 'SOL-A-S925-13-STD' })
  sku!: string;

  @ApiProperty({ enum: STOCK_MOVEMENT_TYPES })
  movementType!: StockMovementType;

  @ApiProperty({ example: -1, description: 'Change of the quantity on hand' })
  quantityChange!: number;

  @ApiProperty({ type: String, nullable: true, example: 'Mất khi kiểm kê' })
  reason!: string | null;

  @ApiProperty({ type: StockMovementPerformerDto })
  performedBy!: StockMovementPerformerDto;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
