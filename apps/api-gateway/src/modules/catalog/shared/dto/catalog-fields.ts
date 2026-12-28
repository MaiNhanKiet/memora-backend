import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
} from 'class-validator';
import { CATALOG_CODE_PATTERN, CATALOG_LIMITS } from '@app/contracts';

/** Keys inside a JSON column stay as they are stored (snake_case). */
export type JsonObject = Record<string, unknown>;

const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export const IsCatalogCode = (example: string) =>
  applyDecorators(
    ApiProperty({
      example,
      maxLength: CATALOG_LIMITS.CODE_LENGTH,
      description: 'Upper case letters, digits, `-` and `_`. Never changes.',
    }),
    IsString(),
    MaxLength(CATALOG_LIMITS.CODE_LENGTH),
    Matches(CATALOG_CODE_PATTERN),
  );

/** In a PATCH a field that is absent or null does not change. */
interface FieldOptions {
  optional?: boolean;
}

const presence = ({ optional = false }: FieldOptions) =>
  optional ? [IsOptional()] : [];

export const IsCatalogName = (example: string, options: FieldOptions = {}) =>
  applyDecorators(
    ApiProperty({
      example,
      maxLength: CATALOG_LIMITS.NAME_LENGTH,
      required: !options.optional,
    }),
    ...presence(options),
    trim(),
    IsString(),
    Matches(/\S/, { message: '$property should not be empty' }),
    MaxLength(CATALOG_LIMITS.NAME_LENGTH),
  );

/** Millimetres or grams, at most 3 decimals. */
export const IsMeasure = (example: number, options: FieldOptions = {}) =>
  applyDecorators(
    ApiProperty({
      example,
      description: 'At most 3 decimals',
      required: !options.optional,
    }),
    ...presence(options),
    IsNumber({ maxDecimalPlaces: 3 }),
    IsPositive(),
    Max(CATALOG_LIMITS.MEASURE),
  );

export const IsSearch = (description: string) =>
  applyDecorators(
    ApiPropertyOptional({ description, maxLength: 100 }),
    IsOptional(),
    trim(),
    IsString(),
    MaxLength(100),
  );

/** The fields every PATCH of the catalog has. */
export class CatalogChangeBodyDto {
  @ApiPropertyOptional({
    description: '`false` hides it from new choices. Nothing is deleted.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      '`updatedAt` of the row the screen shows. When somebody saved it after that, the answer is 409 `…_CHANGED`.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  expectedUpdatedAt?: string;
}
