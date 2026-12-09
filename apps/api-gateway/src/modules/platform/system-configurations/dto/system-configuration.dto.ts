import {
  ApiProperty,
  ApiPropertyOptional,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateBy,
} from 'class-validator';
import {
  SYSTEM_CONFIGURATION_GROUPS,
  SYSTEM_CONFIGURATION_KEYS,
  SYSTEM_CONFIGURATION_VALUE_TYPES,
  SYSTEM_CONFIGURATION_VERSION_STATUSES,
  type SystemConfigurationGroup,
  type SystemConfigurationValueType,
  type SystemConfigurationVersionStatus,
} from '@app/contracts';

const VALUE_SCHEMA: ApiPropertyOptions = {
  oneOf: [{ type: 'number' }, { type: 'string' }],
  description:
    'A number for a NUMBER key; "HH:mm" (Vietnam time, minutes a multiple of 15) for a TIME key; an email address or "" for an EMAIL key.',
  example: 0.85,
};

export class ListSystemConfigurationsQueryDto {
  @ApiPropertyOptional({ enum: SYSTEM_CONFIGURATION_GROUPS })
  @IsOptional()
  @IsIn(SYSTEM_CONFIGURATION_GROUPS)
  group?: SystemConfigurationGroup;
}

export class SystemConfigurationKeyParamDto {
  @ApiProperty({
    enum: SYSTEM_CONFIGURATION_KEYS,
    description: 'An unknown key is 404 SYSTEM_CONFIGURATION_NOT_FOUND.',
  })
  @IsString()
  @MaxLength(120)
  key!: string;
}

export class UpdateSystemConfigurationDto {
  @ApiProperty(VALUE_SCHEMA)
  @ValidateBy({
    name: 'isNumberOrString',
    validator: {
      validate: (value: unknown) =>
        (typeof value === 'number' && Number.isFinite(value)) ||
        (typeof value === 'string' && value.length <= 254),
      defaultMessage: () =>
        'value must be a number or a string of at most 254 characters',
    },
  })
  value!: number | string;

  @ApiProperty({
    minimum: 1,
    example: 1,
    description:
      'version of the key as last read (list or previous PUT). 409 SYSTEM_CONFIGURATION_CONFLICT when the key changed since.',
  })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key. A repeat with the same key, value and caller returns the first result; the same requestId with other data is 409 REQUEST_ID_IN_USE.',
  })
  @IsUUID()
  requestId!: string;
}

export class SystemConfigurationDto {
  @ApiProperty({ enum: SYSTEM_CONFIGURATION_KEYS })
  key!: string;

  @ApiProperty({ enum: SYSTEM_CONFIGURATION_GROUPS })
  group!: SystemConfigurationGroup;

  @ApiProperty({ enum: SYSTEM_CONFIGURATION_VALUE_TYPES })
  valueType!: SystemConfigurationValueType;

  @ApiProperty(VALUE_SCHEMA)
  value!: number | string;

  @ApiProperty({ ...VALUE_SCHEMA, description: 'Registry default' })
  default!: number | string;

  @ApiPropertyOptional({
    oneOf: [{ type: 'number' }, { type: 'string' }],
    description: 'Lowest allowed value (NUMBER and TIME keys)',
  })
  min?: number | string;

  @ApiPropertyOptional({
    oneOf: [{ type: 'number' }, { type: 'string' }],
    description: 'Highest allowed value (NUMBER and TIME keys)',
  })
  max?: number | string;

  @ApiProperty()
  description!: string;

  @ApiProperty({
    example: 1,
    description:
      'Current version; send it back as expectedVersion. 0 when the key has no stored row (migration not applied): it cannot be changed yet.',
  })
  version!: number;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When the current version took effect',
  })
  updatedAt?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Admin who made the current version; absent for the migration seed',
  })
  updatedByUserId?: string;
}

export class SystemConfigurationVersionDto {
  @ApiProperty({ enum: SYSTEM_CONFIGURATION_KEYS })
  key!: string;

  @ApiProperty({ example: 2 })
  version!: number;

  @ApiProperty(VALUE_SCHEMA)
  value!: number | string;

  @ApiProperty({ enum: SYSTEM_CONFIGURATION_VERSION_STATUSES })
  status!: SystemConfigurationVersionStatus;

  @ApiPropertyOptional({ format: 'date-time' })
  effectiveFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the next version replaced it; absent for the current one',
  })
  effectiveTo?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  updatedByUserId?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
