import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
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

export const GLB_CONTENT_TYPE = 'model/gltf-binary';
export const GLB_MAX_BYTES = 26_214_400;
/** Upper bound of gemstone slots in one mapping request. */
export const GLB_MAPPING_MAX_SLOTS = 200;

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateGlbUploadBodyDto {
  @ApiPropertyOptional({
    enum: [GLB_CONTENT_TYPE],
    default: GLB_CONTENT_TYPE,
    description: 'Only model/gltf-binary is accepted',
  })
  @IsOptional()
  @IsIn([GLB_CONTENT_TYPE])
  contentType?: typeof GLB_CONTENT_TYPE;

  @ApiProperty({
    minimum: 1,
    maximum: GLB_MAX_BYTES,
    example: 3_145_728,
    description:
      'Exact byte length of the .glb file (max 25 MB); the upload URL only accepts this length',
  })
  @IsInt()
  @Min(1)
  @Max(GLB_MAX_BYTES)
  sizeBytes!: number;
}

export class GlbSlotMappingInputDto {
  @ApiProperty({ format: 'uuid', description: 'Gemstone slot id' })
  @IsUUID()
  slotId!: string;

  @ApiProperty({
    example: 'GEM_SLOT_MAIN_LEFT',
    maxLength: 120,
    description: 'Exact name of a node in the uploaded GLB',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nodeName!: string;
}

export class RegisterTemplateGlbBodyDto {
  @ApiProperty({
    example: 'templates/<templateId>/models/<uuid>.glb',
    description: 'Asset key returned by POST .../glb/uploads (never a URL)',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  assetKey!: string;

  @ApiPropertyOptional({
    type: [GlbSlotMappingInputDto],
    description:
      'Optional slot/node pairs used instead of the suggestion (must cover every slot). Useful for a DRAFT template, which applies a valid GLB at once.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(GLB_MAPPING_MAX_SLOTS)
  @ValidateNested({ each: true })
  @Type(() => GlbSlotMappingInputDto)
  mapping?: GlbSlotMappingInputDto[];

  @ApiPropertyOptional({
    example: '7b1e2c4d-9a8f-4e3b-a1c2-d3e4f5a6b7c8',
    description:
      'revision of the pending GLB this upload replaces, as the client last read it (GET .../glb/pending). REQUIRED when the template has a pending GLB. When there is none, omit it or send NONE. If the stored pending GLB differs (another upload or an apply happened), nothing is stored or applied and the response is 409 GLB_PENDING_CHANGED:<revision|NONE>.',
  })
  @IsOptional()
  @ValidateIf(
    (dto: RegisterTemplateGlbBodyDto) => dto.expectedPendingRevision !== 'NONE',
  )
  @IsUUID()
  expectedPendingRevision?: string;
}

export class ApplyPendingGlbBodyDto {
  @ApiPropertyOptional({
    description:
      'revision of the pending GLB as the client last read it. If another upload replaced it, nothing is applied and the response is 409 GLB_PENDING_CHANGED:<revision>.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  expectedRevision?: string;

  @ApiProperty({
    type: [GlbSlotMappingInputDto],
    description:
      'Confirmed slot/node pairs: every gemstone slot of the template exactly once, each node present once in the GLB and used by one slot. Empty for a template without slots.',
  })
  @IsArray()
  @ArrayMaxSize(GLB_MAPPING_MAX_SLOTS)
  @ValidateNested({ each: true })
  @Type(() => GlbSlotMappingInputDto)
  mapping!: GlbSlotMappingInputDto[];
}
