import {
  ApiProperty,
  ApiPropertyOptional,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import {
  IsDateString,
  IsDefined,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SETTING_KEYS } from '@app/contracts';

const VALUE_SCHEMA: ApiPropertyOptions = {
  oneOf: [
    { type: 'number' },
    { type: 'string' },
    { type: 'object', additionalProperties: true },
    { type: 'array', items: { type: 'object', additionalProperties: true } },
  ],
};

export class SettingKeyParamDto {
  @ApiProperty({
    enum: SETTING_KEYS,
    description: 'An unknown key is 404 SETTING_NOT_FOUND.',
  })
  @IsString()
  @MaxLength(80)
  key!: string;
}

export class UpdateSettingDto {
  @ApiProperty({
    ...VALUE_SCHEMA,
    description:
      'A number, a string, an object or an array, depending on the key. The rule of each key is in the description of this route.',
    example: 50,
  })
  // Checked by Experience against the rule of the key: 400 SETTING_INVALID_VALUE.
  @IsDefined()
  value!: unknown;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '`updatedAt` as last read; `null` for a key that was never saved. 409 SETTING_CHANGED when somebody saved the key since. Leave it out to skip the check.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  expectedUpdatedAt?: string | null;
}

export class SettingDto {
  @ApiProperty({ enum: SETTING_KEYS })
  key!: string;

  @ApiProperty({ ...VALUE_SCHEMA, description: 'Value in force', example: 50 })
  value!: unknown;

  @ApiProperty({ ...VALUE_SCHEMA, description: 'Default', example: 50 })
  default!: unknown;

  @ApiProperty({ example: 'Phần trăm cọc trên tiền nhẫn' })
  description!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Absent when the key was never saved (default in force)',
  })
  updatedAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  updatedByUserId?: string;
}
