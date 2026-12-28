import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { STOCK_LIMITS } from '@app/contracts';

const { QUANTITY, REASON_MIN_LENGTH, REASON_MAX_LENGTH } = STOCK_LIMITS;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class AllocationParamDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Of the parts of an order or of a work order',
  })
  @IsUUID()
  allocationId!: string;
}

export class ScrapAllocationBodyDto {
  @ApiProperty({
    example: 1,
    minimum: 1,
    description: 'Broken pieces, at most what the allocation has',
  })
  @IsInt()
  @Min(1)
  @Max(QUANTITY)
  quantity!: number;

  @ApiProperty({
    example: 'Viên chủ bị nứt khi gắn',
    minLength: REASON_MIN_LENGTH,
    maxLength: REASON_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @Length(REASON_MIN_LENGTH, REASON_MAX_LENGTH)
  reason!: string;
}

export class ReleaseAllocationBodyDto {
  @ApiProperty({
    example: 'Viên trong lô bị mẻ cạnh',
    minLength: REASON_MIN_LENGTH,
    maxLength: REASON_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @Length(REASON_MIN_LENGTH, REASON_MAX_LENGTH)
  reason!: string;

  @ApiPropertyOptional({
    example: 1,
    minimum: 0,
    default: 0,
    description:
      'RESERVED only: pieces of it that are broken. They are written off, and the ring can get others of the same lot.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(QUANTITY)
  damagedQuantity?: number;
}

export class RingStockAllocationDto {
  @ApiProperty({ format: 'uuid' })
  allocationId!: string;

  @ApiProperty({ format: 'uuid' })
  lotId!: string;

  @ApiProperty({ example: 'LOT-CZ-02' })
  lotCode!: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    enum: ['RESERVED', 'ISSUED'],
    description: 'RESERVED: held for the ring. ISSUED: the Jeweler has it.',
  })
  status!: 'RESERVED' | 'ISSUED';
}

export class RingStockDto {
  @ApiProperty({ format: 'uuid' })
  ringItemComponentId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'CZ-RD-5' })
  sku!: string;

  @ApiProperty({ example: 'CZ tròn 5 mm' })
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MAIN',
    description: 'GEMSTONE: where it is set',
  })
  positionCode!: string | null;

  @ApiProperty({ example: 1, description: 'What the ring needs' })
  quantity!: number;

  @ApiProperty({
    example: 0,
    description: 'Not held: the order has a shortage now',
  })
  quantityMissing!: number;

  @ApiProperty({ type: [RingStockAllocationDto] })
  allocations!: RingStockAllocationDto[];
}
