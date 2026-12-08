import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export const GALLERY_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const GALLERY_MAX_IMAGES = 5;
export const GALLERY_MAX_BYTES = 5_242_880;

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class GalleryUploadFileDto {
  @ApiProperty({ enum: GALLERY_CONTENT_TYPES, example: 'image/jpeg' })
  @IsIn(GALLERY_CONTENT_TYPES)
  contentType!: (typeof GALLERY_CONTENT_TYPES)[number];

  @ApiProperty({
    minimum: 1,
    maximum: GALLERY_MAX_BYTES,
    example: 1_048_576,
    description:
      'Exact byte length of the file; the upload URL only accepts this length',
  })
  @IsInt()
  @Min(1)
  @Max(GALLERY_MAX_BYTES)
  sizeBytes!: number;
}

export class CreateGalleryUploadUrlsBodyDto {
  @ApiProperty({ type: [GalleryUploadFileDto], minItems: 1, maxItems: 5 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GALLERY_MAX_IMAGES)
  @ValidateNested({ each: true })
  @Type(() => GalleryUploadFileDto)
  files!: GalleryUploadFileDto[];
}

export class GalleryImageInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Id of an image already in the gallery; omit for a new image',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    example: 'templates/<templateId>/gallery/<uuid>.jpg',
    description: 'Asset key returned by the upload-urls route (never a URL)',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  assetKey!: string;

  @ApiProperty({ minimum: 0, example: 0 })
  @IsInt()
  @Min(0)
  sortOrder!: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  isPrimary!: boolean;
}

export class ReplaceTemplateGalleryBodyDto {
  @ApiPropertyOptional({
    description:
      'galleryRevision as the client last read it. If the gallery changed since, nothing is saved and the response is 409 GALLERY_CHANGED:<revision>.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  expectedRevision?: string;

  @ApiProperty({
    type: [GalleryImageInputDto],
    maxItems: 5,
    description:
      'The whole gallery after the change. At most 5 images, exactly one primary when not empty.',
  })
  @IsArray()
  @ArrayMaxSize(GALLERY_MAX_IMAGES)
  @ValidateNested({ each: true })
  @Type(() => GalleryImageInputDto)
  images!: GalleryImageInputDto[];
}

export class PublishTemplateBodyDto {
  @ApiPropertyOptional({
    example: '2026-12-07T08:00:00.000Z',
    description:
      'updatedAt of the template as the client last read it. If it changed, the response is 409 TEMPLATE_CHANGED:<updatedAt>.',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;
}
