import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  ENGRAVING_SOURCE_LIMITS,
  SOURCE_TYPES,
  type SourceType,
} from '@app/contracts';

export const IsSourceName = () =>
  applyDecorators(
    ApiProperty({
      example: 'Lời hứa',
      minLength: 1,
      maxLength: ENGRAVING_SOURCE_LIMITS.NAME_LENGTH,
    }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Matches(/\S/, { message: '$property should not be empty' }),
    MaxLength(ENGRAVING_SOURCE_LIMITS.NAME_LENGTH),
  );

export class ListEngravingSourcesQueryDto {
  @ApiPropertyOptional({ enum: SOURCE_TYPES })
  @IsOptional()
  @IsIn(SOURCE_TYPES)
  sourceType?: SourceType;
}

export class CreateEngravingSourceBodyDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'An AUDIO file of this customer from `POST /assets/uploads`, uploaded completely',
  })
  @IsUUID()
  assetId!: string;

  @IsSourceName()
  name!: string;

  @ApiProperty({
    example: 'v1',
    description:
      '`consentPolicyVersion` of `GET /personalization/policies/current` the customer has just agreed to',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  consentVersion!: string;
}

export class RenameEngravingSourceBodyDto {
  @IsSourceName()
  name!: string;
}

export class EngravingSourceDto {
  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty({ enum: SOURCE_TYPES })
  sourceType!: SourceType;

  @ApiProperty({ example: 'Lời hứa' })
  name!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Play it with `GET /assets/:assetId/url`. Null for a fingerprint, which is never opened.',
  })
  assetId!: string | null;

  @ApiProperty({ example: 'v1' })
  consentVersion!: string;

  @ApiProperty({ format: 'date-time' })
  consentedAt!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({
    example: 12387,
    description:
      'Of a sound wave. Absent: it was never cleaned, so it cannot be engraved; upload it again.',
  })
  durationMs?: number;
}
