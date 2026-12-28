import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** CAT-LAYOUT: one slot of a gemstone group. */
export class GemstoneLayoutSlotInputDto {
  @ApiPropertyOptional({
    example: 1,
    minimum: 1,
    maximum: 999,
    description:
      'Position inside the group, unique per group. Default: position in the list, from 1. Slots of a kept group are matched by slotIndex.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  slotIndex?: number;

  @ApiPropertyOptional({
    example: 'GEM_SLOT_MAIN_1',
    maxLength: 60,
    description:
      'Unique per group. Default GEM_SLOT_<GROUP CODE>_<slotIndex>, the name the GLB check looks for.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_]{1,60}$/)
  code?: string;

  @ApiPropertyOptional({
    example: 'GEM_SLOT_MAIN_1',
    maxLength: 120,
    description:
      'GLB node of the stone seat, unique in the template. Default: the slot code. The GLB check maps it again when a GLB is applied.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_.:-]{1,120}$/)
  glbNodeName?: string;
}

/** CAT-LAYOUT: one gemstone group and its slots. */
export class GemstoneLayoutGroupInputDto {
  @ApiProperty({
    example: 'MAIN',
    description:
      'Unique per template, A-Z 0-9 _ (2-60). Groups are matched by code: keeping a code keeps its compatibilities.',
  })
  @IsString()
  @Matches(/^[A-Z0-9_]{2,60}$/)
  code!: string;

  @ApiPropertyOptional({ example: 'Main stone', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'The customer must pick a stone for this group.',
  })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({
    minimum: 1,
    description: 'Display order. Default: position in the list, from 1.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  sequenceNo?: number;

  @ApiProperty({ type: [GemstoneLayoutSlotInputDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => GemstoneLayoutSlotInputDto)
  slots!: GemstoneLayoutSlotInputDto[];
}

export class ReplaceGemstoneLayoutBodyDto {
  @ApiProperty({
    example: '3f1a9c0d2b7e4a61',
    description:
      'revision from GET .../gemstone-layout. A stale value is 409 GEMSTONE_LAYOUT_CHANGED:<current revision>; nothing is saved.',
  })
  @IsString()
  @Matches(/^[0-9a-f]{16}$/)
  expectedRevision!: string;

  @ApiProperty({
    type: [GemstoneLayoutGroupInputDto],
    maxItems: 20,
    description:
      'The whole layout (at most 20 groups, 50 slots). An empty list makes a plain ring (DRAFT only).',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => GemstoneLayoutGroupInputDto)
  groups!: GemstoneLayoutGroupInputDto[];
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class GemstoneLayoutSlotDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'GEM_SLOT_MAIN_1' })
  code!: string;

  @ApiProperty({ example: 1 })
  slotIndex!: number;

  @ApiProperty({ example: 'GEM_SLOT_MAIN_1' })
  glbNodeName!: string;
}

export class GemstoneLayoutGroupDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'MAIN' })
  code!: string;

  @ApiPropertyOptional({ example: 'Main stone' })
  name?: string;

  @ApiProperty()
  isRequired!: boolean;

  @ApiProperty({ example: 'INDEPENDENT' })
  selectionMode!: string;

  @ApiProperty({ example: 1 })
  sequenceNo!: number;

  @ApiProperty({ type: [GemstoneLayoutSlotDto] })
  slots!: GemstoneLayoutSlotDto[];
}

export class GemstoneLayoutCompatibilityDto {
  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneGroupId!: string;

  @ApiProperty({ type: [String], description: 'Allowed gemstone option ids' })
  gemstoneOptionIds!: string[];

  @ApiProperty({
    description:
      'Send as expectedRevision on PUT /admin/catalog/compatibilities for this variant and group.',
  })
  revision!: string;
}

export class AdminGemstoneLayoutResponseDto {
  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({
    example: 'DRAFT',
    enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'],
  })
  templateStatus!: string;

  @ApiProperty({
    example: '3f1a9c0d2b7e4a61',
    description: 'Send back as expectedRevision on PUT .../gemstone-layout.',
  })
  revision!: string;

  @ApiProperty({ type: [GemstoneLayoutGroupDto] })
  groups!: GemstoneLayoutGroupDto[];

  @ApiProperty({
    type: [GemstoneLayoutCompatibilityDto],
    description:
      'Every variant of the template (any status) x every group, including empty sets.',
  })
  compatibilities!: GemstoneLayoutCompatibilityDto[];
}
