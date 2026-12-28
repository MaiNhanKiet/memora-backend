import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ASSET_FILE_NAME_MAX_LENGTH,
  UPLOADABLE_ASSET_TYPES,
  type UploadableAssetType,
} from '@app/contracts';

export class CreateAssetUploadDto {
  @ApiProperty({ enum: UPLOADABLE_ASSET_TYPES })
  @IsIn(UPLOADABLE_ASSET_TYPES)
  assetType!: UploadableAssetType;

  @ApiProperty({
    maxLength: ASSET_FILE_NAME_MAX_LENGTH,
    example: 'nhan-kim-cuong.jpg',
    description: 'Shown to people. Never used as the storage path.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(ASSET_FILE_NAME_MAX_LENGTH)
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000-\u001f\u007f/\\]*$/, {
    message: 'fileName must not contain a path or control characters',
  })
  fileName!: string;

  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  @MaxLength(100)
  mimeType!: string;

  @ApiProperty({ minimum: 1, example: 245_760, description: 'Exact size' })
  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @ApiPropertyOptional({
    default: true,
    description:
      '`false`: anybody signed in may open it. Only IMAGE and MODEL_3D, with `catalog.manage`.',
  })
  @Transform(({ value }: { value: unknown }) => value ?? true)
  @IsBoolean()
  isPrivate: boolean = true;
}

export class AssetUploadDto {
  @ApiProperty({ format: 'uuid' })
  assetId!: string;

  @ApiProperty({
    description:
      'Send the file here within 15 minutes. Anybody who has this link can use it: do not log it.',
  })
  uploadUrl!: string;

  @ApiProperty({ example: 'PUT' })
  method!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { 'Content-Type': 'image/jpeg' },
    description: 'Send exactly these headers with the file',
  })
  headers!: Record<string, string>;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class AssetUrlDto {
  @ApiProperty({
    description:
      'Opens the file for 10 minutes. Anybody who has this link can use it: do not log it.',
  })
  url!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty()
  fileName!: string;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType!: string;

  @ApiProperty({ example: 245_760 })
  sizeBytes!: number;
}
