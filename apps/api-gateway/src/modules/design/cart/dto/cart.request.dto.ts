import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CART_LIMITS } from '@app/contracts';

export class CartStoneBodyDto {
  @ApiProperty({ example: 'MAIN', description: 'Stone group of the ring' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  gemstoneId!: string;

  @ApiProperty({
    example: 1,
    minimum: 1,
    maximum: CART_LIMITS.STONE_QUANTITY,
    description: 'Stones of this kind in the group, for one ring',
  })
  @IsInt()
  @Min(1)
  @Max(CART_LIMITS.STONE_QUANTITY)
  quantity!: number;
}

const isRing = ({ designId, ringVariantId, stones }: AddCartItemBodyDto) =>
  designId === undefined || ringVariantId !== undefined || stones !== undefined;

export class AddCartItemBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A ring from the shop. Needs `stones` too.',
  })
  @ValidateIf(isRing)
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({
    type: [CartStoneBodyDto],
    description: 'Empty for a ring without stones. Needs `ringVariantId` too.',
  })
  @ValidateIf(isRing)
  @IsArray()
  @ArrayMaxSize(CART_LIMITS.STONES)
  @ValidateNested({ each: true })
  @Type(() => CartStoneBodyDto)
  stones?: CartStoneBodyDto[];

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'A saved PRESET design of the signed-in customer, instead of `ringVariantId` with `stones`',
  })
  @ValidateIf(({ designId }: AddCartItemBodyDto) => designId !== undefined)
  @IsUUID()
  designId?: string;

  @ApiPropertyOptional({
    example: 1,
    minimum: 1,
    maximum: CART_LIMITS.QUANTITY,
    description: 'Default: 1 for a ring, the quantity of the design for one',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CART_LIMITS.QUANTITY)
  quantity?: number;
}

const changesRing = ({ ringVariantId, stones }: UpdateCartItemBodyDto) =>
  ringVariantId !== undefined || stones !== undefined;

export class UpdateCartItemBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Another blank. Needs `stones` too.',
  })
  @ValidateIf(changesRing)
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({
    type: [CartStoneBodyDto],
    description: 'Replaces every stone. Needs `ringVariantId` too.',
  })
  @ValidateIf(changesRing)
  @IsArray()
  @ArrayMaxSize(CART_LIMITS.STONES)
  @ValidateNested({ each: true })
  @Type(() => CartStoneBodyDto)
  stones?: CartStoneBodyDto[];

  @ApiPropertyOptional({
    example: 2,
    minimum: 1,
    maximum: CART_LIMITS.QUANTITY,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CART_LIMITS.QUANTITY)
  quantity?: number;
}

export class ValidateCheckoutBodyDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'The items the customer wants to order now',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CART_LIMITS.ITEMS * 2)
  @IsUUID(undefined, { each: true })
  itemIds!: string[];
}

export class CartItemParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  itemId!: string;
}
