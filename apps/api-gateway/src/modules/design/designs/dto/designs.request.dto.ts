import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  CART_LIMITS,
  CATALOG_CODE_PATTERN,
  CATALOG_LIMITS,
  DESIGN_LIMITS,
  DESIGN_STATUSES,
  DESIGN_TYPES,
  ENGRAVING_FONT_PATTERN,
  FINGERPRINT_SHAPES,
  PRICED_ENGRAVING_TYPES,
  SOUNDWAVE_SEGMENT_MS,
  SOUNDWAVE_WAVECODE_STYLES,
  type DesignStatus,
  type DesignType,
  type FingerprintShape,
  type PricedEngravingType,
  type SoundwaveWavecodeStyle,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

// Types and sizes only. What goes together, and what the blank allows, is checked by Commerce.

const ENGRAVING_STYLES = [...SOUNDWAVE_WAVECODE_STYLES, ...FINGERPRINT_SHAPES];

const IsVector = (description: string, example: number[], reach: number) =>
  applyDecorators(
    ApiProperty({ type: [Number], example, description }),
    IsArray(),
    ArrayMinSize(3),
    ArrayMaxSize(3),
    IsNumber({}, { each: true }),
    Min(-reach, { each: true }),
    Max(reach, { each: true }),
  );

const IsMillimetres = (max: number) =>
  applyDecorators(IsNumber({ maxDecimalPlaces: 3 }), IsPositive(), Max(max));

const IsPartCode = (example: string, description: string) =>
  applyDecorators(
    ApiProperty({ example, description }),
    IsString(),
    MaxLength(CATALOG_LIMITS.CODE_LENGTH),
    Matches(CATALOG_CODE_PATTERN),
  );

export class StonePlacementBodyDto {
  @IsVector('x, y, z in millimetres', [0, 10.2, 0], DESIGN_LIMITS.REACH_MM)
  position!: number[];

  @IsVector('x, y, z in degrees', [0, 0, 0], 360)
  rotation!: number[];
}

export class EngravingPlacementBodyDto extends StonePlacementBodyDto {
  @ApiProperty({ example: 6, maximum: DESIGN_LIMITS.ENGRAVING_WIDTH_MM })
  @IsMillimetres(DESIGN_LIMITS.ENGRAVING_WIDTH_MM)
  widthMm!: number;
}

export class DesignStoneBodyDto {
  @IsPartCode('MAIN', 'Stone group of the ring')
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

  @ApiPropertyOptional({
    type: [StonePlacementBodyDto],
    description:
      'CUSTOM only. One per stone, or none: the stones then go into the slots of the blank.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DESIGN_LIMITS.PLACEMENTS)
  @ValidateNested({ each: true })
  @Type(() => StonePlacementBodyDto)
  placements?: StonePlacementBodyDto[];
}

export class DesignEngravingBodyDto {
  @ApiProperty({
    enum: PRICED_ENGRAVING_TYPES,
    description:
      'TEXT: `text`, `font`, `heightMm`. SOUNDWAVE: `engravingSourceId`, `style`, `segmentStartMs`. FINGERPRINT: `engravingSourceId`, `style`.',
  })
  @IsIn(PRICED_ENGRAVING_TYPES)
  engravingType!: PricedEngravingType;

  @IsPartCode('INNER_TEXT', 'One engraving per zone')
  zoneCode!: string;

  @ApiPropertyOptional({
    example: 'A & B',
    description:
      'One line. At most `max_chars` of the zone, else 50. A draft may leave it empty.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  text?: string;

  @ApiPropertyOptional({ example: 'Great Vibes', maxLength: 60 })
  @IsOptional()
  @IsString()
  @Matches(ENGRAVING_FONT_PATTERN)
  font?: string;

  @ApiPropertyOptional({ example: 2, maximum: DESIGN_LIMITS.TEXT_HEIGHT_MM })
  @IsOptional()
  @IsMillimetres(DESIGN_LIMITS.TEXT_HEIGHT_MM)
  heightMm?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'From `GET /engraving-sources`, of the same type. A draft may leave out the one of a SOUNDWAVE. A FINGERPRINT without one is taken in the store after the deposit.',
  })
  @IsOptional()
  @IsUUID()
  engravingSourceId?: string;

  @ApiPropertyOptional({
    enum: ENGRAVING_STYLES,
    description:
      'SOUNDWAVE: CLASSIC (default), HAIRLINE, OSCILLOSCOPE. FINGERPRINT: NATURAL (default), CIRCLE, HEART, SQUARE.',
  })
  @IsOptional()
  @IsIn(ENGRAVING_STYLES)
  style?: SoundwaveWavecodeStyle | FingerprintShape;

  @ApiPropertyOptional({
    example: 1200,
    default: 0,
    maximum: DESIGN_LIMITS.SEGMENT_START_MS,
    description: `Start of the engraved part, which is always ${SOUNDWAVE_SEGMENT_MS} ms long`,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(DESIGN_LIMITS.SEGMENT_START_MS)
  segmentStartMs?: number;

  @ApiPropertyOptional({
    type: EngravingPlacementBodyDto,
    description:
      'CUSTOM only. Needed when the blank has no such zone for this type.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EngravingPlacementBodyDto)
  placement?: EngravingPlacementBodyDto;
}

export class DesignChangesBodyDto {
  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsMillimetres(1000)
  bandWidthMm?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsMillimetres(1000)
  bandThicknessMm?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsMillimetres(1000)
  faceWidthMm?: number;
}

const IsStoneList = () =>
  applyDecorators(
    IsOptional(),
    IsArray(),
    ArrayMaxSize(CART_LIMITS.STONES),
    ValidateNested({ each: true }),
    Type(() => DesignStoneBodyDto),
  );

const IsEngravingList = () =>
  applyDecorators(
    IsOptional(),
    IsArray(),
    ArrayMaxSize(DESIGN_LIMITS.ENGRAVINGS),
    ValidateNested({ each: true }),
    Type(() => DesignEngravingBodyDto),
  );

/** What a new design and a change of one have in common. */
class DesignFieldsBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Lá xanh',
    minLength: 1,
    maxLength: DESIGN_LIMITS.NAME_LENGTH,
    description: 'Null: no name',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/, { message: '$property should not be empty' })
  @MaxLength(DESIGN_LIMITS.NAME_LENGTH)
  name?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'PRESET: the ring, required. CUSTOM: the blank it starts from. Null: no blank.',
  })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'CUSTOM only: when it differs from the blank, or there is no blank. Null: the one of the blank.',
  })
  @IsOptional()
  @IsUUID()
  materialId?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'CUSTOM only, the same as `materialId`',
  })
  @IsOptional()
  @IsUUID()
  ringSizeId?: string | null;

  @ApiPropertyOptional({
    type: DesignChangesBodyDto,
    description:
      'CUSTOM only. Replaces all the changes. A measure needs both its minimum and maximum in `geometrySpec.limits` of the blank.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DesignChangesBodyDto)
  changes?: DesignChangesBodyDto;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 0.92,
    description:
      'CUSTOM with a blank made by AI only: brings its model to the real size. Null: remove it.',
  })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  @Max(DESIGN_LIMITS.GLB_SCALE)
  glbScale?: number | null;

  @ApiPropertyOptional({
    type: [DesignStoneBodyDto],
    description: 'Replaces every stone',
  })
  @IsStoneList()
  stones?: DesignStoneBodyDto[];

  @ApiPropertyOptional({
    type: [DesignEngravingBodyDto],
    description: 'Replaces every engraving',
  })
  @IsEngravingList()
  engravings?: DesignEngravingBodyDto[];

  @ApiPropertyOptional({
    default: false,
    description:
      'Digital Memory. Needs an engraved fingerprint or sound wave to scan.',
  })
  @IsOptional()
  @IsBoolean()
  memoryEnabled?: boolean;

  @ApiPropertyOptional({
    example: 1,
    default: 1,
    minimum: 1,
    maximum: CART_LIMITS.QUANTITY,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CART_LIMITS.QUANTITY)
  quantity?: number;
}

export class CreateDesignBodyDto extends DesignFieldsBodyDto {
  @ApiProperty({ enum: DESIGN_TYPES })
  @IsIn(DESIGN_TYPES)
  designType!: DesignType;
}

/** An absent field stays. Null does the same, except where it removes the value. */
export class UpdateDesignBodyDto extends DesignFieldsBodyDto {
  @ApiPropertyOptional({
    enum: DESIGN_TYPES,
    description: 'CUSTOM turns a Preset into a Custom ring, for good',
  })
  @IsOptional()
  @IsIn(DESIGN_TYPES)
  designType?: DesignType;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      '`updatedAt` of the design the page shows. When it was changed after that, the answer is 409 `DESIGN_CHANGED`.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  expectedUpdatedAt?: string;
}

export class ListDesignsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ enum: DESIGN_STATUSES })
  @IsOptional()
  @IsIn(DESIGN_STATUSES)
  status?: DesignStatus;

  @ApiPropertyOptional({ enum: DESIGN_TYPES })
  @IsOptional()
  @IsIn(DESIGN_TYPES)
  designType?: DesignType;
}

export class EstimateCustomRingBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The blank it starts from. Absent: a blank made by AI.',
  })
  @IsOptional()
  @IsUUID()
  ringVariantId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'When it differs from the blank, or there is no blank',
  })
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The same' })
  @IsOptional()
  @IsUUID()
  ringSizeId?: string;

  @ApiPropertyOptional({
    type: [DesignStoneBodyDto],
    description: 'As in a design. Positions do not change the estimate.',
  })
  @IsStoneList()
  stones?: DesignStoneBodyDto[];

  @ApiPropertyOptional({
    type: [DesignEngravingBodyDto],
    description: 'As in a design',
  })
  @IsEngravingList()
  engravings?: DesignEngravingBodyDto[];
}
