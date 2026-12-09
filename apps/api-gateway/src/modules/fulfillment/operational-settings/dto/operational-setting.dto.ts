import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsNumber, IsUUID, Matches } from 'class-validator';
import {
  OPERATIONAL_SETTING_KEYS,
  type OperationalSettingKey,
} from '@app/contracts';

const VALUE_RULES =
  'DELIVERY_BOOKABLE_CAPACITY_RATIO: share of the DRAFT trip capacity of a day that customers may book, 0.5 to 1.0 with at most 2 decimals (default 0.85). REDELIVERY_FEE_VND: fee of a customer-fault redelivery in VND, integer 0 to 500000 (default 30000).';

export class OperationalSettingKeyParamDto {
  @ApiProperty({ enum: OPERATIONAL_SETTING_KEYS })
  @IsIn(OPERATIONAL_SETTING_KEYS)
  key!: OperationalSettingKey;
}

export class UpdateOperationalSettingDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key. A repeat with the same key, value and caller returns the first result; the same requestId with other data is 409.',
  })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ description: VALUE_RULES, example: 0.85 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  value!: number;

  @ApiProperty({
    format: 'date-time',
    description:
      'updatedAt of the setting as last read (GET or the previous PATCH response). 409 OPERATIONAL_SETTING_CONFLICT when the setting changed since.',
    example: '2026-12-09T08:00:00.000Z',
  })
  @IsISO8601({ strict: true })
  @Matches(/T\d{2}:\d{2}/, { message: 'expectedUpdatedAt must include a time' })
  expectedUpdatedAt!: string;
}

export class OperationalSettingDto {
  @ApiProperty({ enum: OPERATIONAL_SETTING_KEYS })
  key!: string;

  @ApiProperty({ description: VALUE_RULES, example: 0.85 })
  value!: number;

  @ApiProperty({
    format: 'date-time',
    description: 'Send it back as expectedUpdatedAt to change the setting',
  })
  updatedAt!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'ADMIN who made the last change. Absent while the migration default is in force.',
  })
  updatedByUserId?: string;
}
