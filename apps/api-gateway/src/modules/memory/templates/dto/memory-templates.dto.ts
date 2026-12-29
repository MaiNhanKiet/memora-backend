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
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MEMORY_COLOR_PATTERN,
  MEMORY_LIMITS,
  MEMORY_SLOT_KEY_PATTERN,
  MEMORY_SLOT_TYPES,
  MEMORY_TEMPLATE_CODE_PATTERN,
  type MemorySlotType,
} from '@app/contracts';
import { IfSent } from '../../cards/dto/memory-cards.request.dto';
import {
  MemorySlotDto,
  MemoryTemplateLookDto,
} from '../../cards/dto/memory-cards.response.dto';

const { IMAGES, SLOTS, SORT_ORDER, SOUNDS, TEMPLATE_NAME_LENGTH, TEXT_LENGTH } =
  MEMORY_LIMITS;
const SLOTS_HINT = `In the order of the page. At most ${IMAGES} IMAGE and ${SOUNDS} AUDIO.`;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class MemoryTemplateOptionDto extends MemoryTemplateLookDto {
  @ApiProperty({
    type: [MemorySlotDto],
    description: 'In the order of the page',
  })
  slots!: MemorySlotDto[];
}

export class ManagedMemoryTemplateDto extends MemoryTemplateOptionDto {
  @ApiProperty()
  sortOrder!: number;

  @ApiProperty({
    description:
      'False: nobody can choose it; the memories that have it keep it',
  })
  active!: boolean;

  @ApiProperty({ description: 'How many memories have it' })
  usageCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class MemoryTemplateParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  templateId!: string;
}

export class ListMemoryTemplatesQueryDto {
  @ApiPropertyOptional({ type: Boolean, description: 'Left out: all of them' })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class MemorySlotRuleBodyDto {
  @ApiProperty({
    example: 'title',
    description: 'Small letters, digits and `_`, a letter first',
  })
  @IsString()
  @Matches(MEMORY_SLOT_KEY_PATTERN)
  key!: string;

  @ApiProperty({ enum: MEMORY_SLOT_TYPES })
  @IsIn(MEMORY_SLOT_TYPES)
  type!: MemorySlotType;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: TEXT_LENGTH,
    description: `Only for a TEXT. Left out: ${TEXT_LENGTH}.`,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(TEXT_LENGTH)
  maxLength?: number | null;
}

export class CreateMemoryTemplateBodyDto {
  @ApiProperty({
    example: 'CLASSIC',
    description: 'Capitals, digits and `_`. Never changes.',
  })
  @IsString()
  @Matches(MEMORY_TEMPLATE_CODE_PATTERN)
  code!: string;

  @ApiProperty({ maxLength: TEMPLATE_NAME_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEMPLATE_NAME_LENGTH)
  name!: string;

  @ApiProperty({ example: '#5A3A2E' })
  @IsString()
  @Matches(MEMORY_COLOR_PATTERN)
  textColor!: string;

  @ApiProperty({ example: '#FFF8F0' })
  @IsString()
  @Matches(MEMORY_COLOR_PATTERN)
  backgroundColor!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'A public picture of `POST /assets/uploads`',
  })
  @IsOptional()
  @IsUUID()
  previewAssetId?: string | null;

  @ApiProperty({ type: [MemorySlotRuleBodyDto], description: SLOTS_HINT })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SLOTS)
  @ValidateNested({ each: true })
  @Type(() => MemorySlotRuleBodyDto)
  slots!: MemorySlotRuleBodyDto[];

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: SORT_ORDER })
  @IfSent()
  @IsInt()
  @Min(0)
  @Max(SORT_ORDER)
  sortOrder?: number;
}

export class UpdateMemoryTemplateBodyDto {
  @ApiProperty({
    format: 'date-time',
    description: '`updatedAt` of the last read. 409 when it was changed since.',
  })
  @IsISO8601()
  expectedUpdatedAt!: string;

  @ApiPropertyOptional({ maxLength: TEMPLATE_NAME_LENGTH })
  @Trim()
  @IfSent()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEMPLATE_NAME_LENGTH)
  name?: string;

  @ApiPropertyOptional({ example: '#5A3A2E' })
  @IfSent()
  @IsString()
  @Matches(MEMORY_COLOR_PATTERN)
  textColor?: string;

  @ApiPropertyOptional({ example: '#FFF8F0' })
  @IfSent()
  @IsString()
  @Matches(MEMORY_COLOR_PATTERN)
  backgroundColor?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null removes it',
  })
  @IsOptional()
  @IsUUID()
  previewAssetId?: string | null;

  @ApiPropertyOptional({
    type: [MemorySlotRuleBodyDto],
    description: `All of them. ${SLOTS_HINT} What customers have in a slot that is not here is kept and not shown.`,
  })
  @IfSent()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SLOTS)
  @ValidateNested({ each: true })
  @Type(() => MemorySlotRuleBodyDto)
  slots?: MemorySlotRuleBodyDto[];

  @ApiPropertyOptional({ minimum: 0, maximum: SORT_ORDER })
  @IfSent()
  @IsInt()
  @Min(0)
  @Max(SORT_ORDER)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IfSent()
  @IsBoolean()
  active?: boolean;
}
