import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  MEMORY_CONTENT_TYPES,
  MEMORY_TEMPLATE_DELETE_RESULTS,
  MEMORY_TEMPLATE_FRAME_STYLES,
  MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS,
  MEMORY_TEMPLATE_STATUSES,
  type MemoryContentType,
  type MemoryTemplateDeleteResult,
  type MemoryTemplateFrameStyle,
  type MemoryTemplateStatus,
} from '@app/contracts';
import { IsMemoryLayoutJson } from '../../contents/dto/memory-layout-json.validator';

const COLOR = /^#[0-9A-Fa-f]{6}$/;
const TEMPLATE_CODE = /^[A-Z0-9_]{2,50}$/;
const ASSET_KEY_MAX = 300;

/** Only the PATCH fields that may be cleared accept null; the others must be absent or valid. */
const isSent = (field: string) => (body: Record<string, unknown>) =>
  body[field] !== undefined;

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class MemoryTemplateThemeDto {
  @ApiProperty({ example: '#B5546A', pattern: COLOR.source })
  @Matches(COLOR)
  primaryColor!: string;

  @ApiProperty({ example: '#FFF6F7', pattern: COLOR.source })
  @Matches(COLOR)
  backgroundColor!: string;

  @ApiProperty({ example: '#2B2B2B', pattern: COLOR.source })
  @Matches(COLOR)
  textColor!: string;

  @ApiPropertyOptional({
    example: 'Playfair Display',
    minLength: 1,
    maxLength: 64,
    description:
      'The app falls back to its default font when it does not support this one.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  fontFamily?: string;

  @ApiPropertyOptional({
    enum: MEMORY_TEMPLATE_FRAME_STYLES,
    default: 'NONE',
  })
  @IsOptional()
  @IsIn(MEMORY_TEMPLATE_FRAME_STYLES)
  frameStyle?: MemoryTemplateFrameStyle;
}

export class MemoryTemplateSampleSectionDto {
  @ApiProperty({ enum: MEMORY_CONTENT_TYPES, example: 'TEXT' })
  @IsIn(MEMORY_CONTENT_TYPES)
  contentType!: MemoryContentType;

  @ApiPropertyOptional({
    maxLength: 200,
    example: 'Câu chuyện của chúng mình',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 2000, example: 'Viết lời nhắn...' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  placeholderText?: string;

  @ApiPropertyOptional({
    description:
      'JSON object string, at most 8 KB (UTF-8). Otherwise 400 MEMORY_LAYOUT_INVALID.',
    example: '{"align":"center"}',
  })
  @IsOptional()
  @IsString()
  @IsMemoryLayoutJson()
  layoutJson?: string;
}

export class ListAdminMemoryTemplatesQueryDto {
  @ApiPropertyOptional({
    enum: MEMORY_TEMPLATE_STATUSES,
    description: 'Omit to list every template.',
  })
  @IsOptional()
  @IsIn(MEMORY_TEMPLATE_STATUSES)
  status?: MemoryTemplateStatus;
}

export class CreateMemoryTemplateBodyDto {
  @ApiProperty({
    example: 'ROMANTIC_ROSE',
    pattern: TEMPLATE_CODE.source,
    description: 'Unique; cannot change after creation.',
  })
  @Matches(TEMPLATE_CODE)
  code!: string;

  @ApiProperty({ maxLength: 100, example: 'Hoa hồng lãng mạn' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ minimum: 0, example: 0 })
  @IsInt()
  @Min(0)
  sortOrder!: number;

  @ApiProperty({ type: MemoryTemplateThemeDto })
  @ValidateNested()
  @Type(() => MemoryTemplateThemeDto)
  theme!: MemoryTemplateThemeDto;

  @ApiPropertyOptional({
    type: [MemoryTemplateSampleSectionDto],
    maxItems: MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS,
    description: 'Defaults to an empty list.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS)
  @ValidateNested({ each: true })
  @Type(() => MemoryTemplateSampleSectionDto)
  sampleSections?: MemoryTemplateSampleSectionDto[];

  @ApiPropertyOptional({
    description: 'assetKey from POST /admin/memory/templates/media/initiate',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ASSET_KEY_MAX)
  previewAssetKey?: string;

  @ApiPropertyOptional({
    description: 'assetKey from POST /admin/memory/templates/media/initiate',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ASSET_KEY_MAX)
  backgroundAssetKey?: string;
}

export class UpdateMemoryTemplateBodyDto {
  @ApiProperty({
    description:
      'updatedAt of the last read. A mismatch is 409 MEMORY_TEMPLATE_STALE.',
  })
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf(isSent('name'))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    nullable: true,
    description: 'null clears the description.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ minimum: 0 })
  @ValidateIf(isSent('sortOrder'))
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ type: MemoryTemplateThemeDto })
  @ValidateIf(isSent('theme'))
  @ValidateNested()
  @Type(() => MemoryTemplateThemeDto)
  theme?: MemoryTemplateThemeDto;

  @ApiPropertyOptional({
    type: [MemoryTemplateSampleSectionDto],
    maxItems: MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS,
    description: 'Replaces the whole list when sent.',
  })
  @ValidateIf(isSent('sampleSections'))
  @IsArray()
  @ArrayMaxSize(MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS)
  @ValidateNested({ each: true })
  @Type(() => MemoryTemplateSampleSectionDto)
  sampleSections?: MemoryTemplateSampleSectionDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'null removes the preview image.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ASSET_KEY_MAX)
  previewAssetKey?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'null removes the background image.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ASSET_KEY_MAX)
  backgroundAssetKey?: string | null;

  @ApiPropertyOptional({
    enum: MEMORY_TEMPLATE_STATUSES,
    description:
      'INACTIVE hides the template from customers; cards already using it keep it.',
  })
  @ValidateIf(isSent('status'))
  @IsIn(MEMORY_TEMPLATE_STATUSES)
  status?: MemoryTemplateStatus;
}

export class InitiateTemplateMediaUploadBodyDto {
  @ApiProperty({ example: 'rose-preview.webp' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({
    example: 'image/webp',
    description:
      'image/jpeg, image/png or image/webp. Otherwise 400 MEMORY_MEDIA_TYPE_NOT_ALLOWED.',
  })
  @IsString()
  @IsNotEmpty()
  contentType!: string;

  @ApiProperty({ example: 524288, description: 'Bytes, at most 10 MB' })
  @IsInt()
  @Min(1)
  fileSize!: number;
}

export class SetCardTemplateBodyDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'ACTIVE template id, or null to go back to the default look.',
  })
  @ValidateIf((body: SetCardTemplateBodyDto) => body.templateId !== null)
  @IsUUID()
  templateId!: string | null;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class MemoryTemplateThemeResponseDto {
  @ApiProperty({ example: '#B5546A' })
  primaryColor!: string;

  @ApiProperty({ example: '#FFF6F7' })
  backgroundColor!: string;

  @ApiProperty({ example: '#2B2B2B' })
  textColor!: string;

  @ApiPropertyOptional({ example: 'Playfair Display' })
  fontFamily?: string;

  @ApiProperty({ enum: MEMORY_TEMPLATE_FRAME_STYLES })
  frameStyle!: MemoryTemplateFrameStyle;
}

export class MemoryTemplateSampleSectionResponseDto {
  @ApiProperty({ enum: MEMORY_CONTENT_TYPES })
  contentType!: MemoryContentType;

  @ApiPropertyOptional()
  title?: string;

  @ApiPropertyOptional()
  placeholderText?: string;

  @ApiPropertyOptional()
  layoutJson?: string;
}

export class MemoryTemplateOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ROMANTIC_ROSE' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty({ type: MemoryTemplateThemeResponseDto })
  theme!: MemoryTemplateThemeResponseDto;

  @ApiProperty({
    type: [MemoryTemplateSampleSectionResponseDto],
    description:
      'Only for pre-filling an empty card; the backend never creates contents from it.',
  })
  sampleSections!: MemoryTemplateSampleSectionResponseDto[];

  @ApiPropertyOptional({ description: 'Signed URL, about 15 minutes' })
  previewUrl?: string;

  @ApiPropertyOptional({ description: 'Signed URL, about 15 minutes' })
  backgroundUrl?: string;
}

export class MemoryTemplateAdminDto extends MemoryTemplateOptionDto {
  @ApiProperty({ enum: MEMORY_TEMPLATE_STATUSES })
  status!: MemoryTemplateStatus;

  @ApiProperty()
  sortOrder!: number;

  @ApiPropertyOptional()
  previewAssetKey?: string;

  @ApiPropertyOptional()
  backgroundAssetKey?: string;

  @ApiProperty({ description: 'Cards that use the template' })
  usageCount!: number;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({ description: 'Send it back as expectedUpdatedAt on PATCH' })
  updatedAt!: string;
}

export class DeleteMemoryTemplateResponseDto {
  @ApiProperty({ enum: MEMORY_TEMPLATE_DELETE_RESULTS })
  result!: MemoryTemplateDeleteResult;

  @ApiPropertyOptional({ description: 'Set when result is DEACTIVATED' })
  usageCount?: number;
}

/** Template of a card on the read paths. */
export class MemoryCardTemplateDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ROMANTIC_ROSE' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: MemoryTemplateThemeResponseDto })
  theme!: MemoryTemplateThemeResponseDto;

  @ApiPropertyOptional({ description: 'Signed URL, about 15 minutes' })
  backgroundUrl?: string;
}

export class SetCardTemplateResponseDto {
  @ApiProperty({ format: 'uuid' })
  cardId!: string;

  @ApiProperty({ type: MemoryCardTemplateDto, nullable: true })
  template!: MemoryCardTemplateDto | null;
}
