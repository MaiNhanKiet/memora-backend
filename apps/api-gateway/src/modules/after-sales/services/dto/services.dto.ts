import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CARE_SERVICE_LIMITS,
  CARE_SERVICE_TYPES,
  type CareServiceType,
} from '@app/contracts';

const { CODE_LENGTH, DAYS, NAME_LENGTH, NOTE_LENGTH, PRICE_VND } =
  CARE_SERVICE_LIMITS;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
/** Absent, but not null. */
const IfSent = () => ValidateIf((_, value) => value !== undefined);

export class CareServiceDto {
  @ApiProperty({ format: 'uuid' })
  serviceId!: string;

  @ApiProperty({ example: 'PM_POLISH' })
  code!: string;

  @ApiProperty({ example: 'Đánh bóng và xi lại' })
  name!: string;

  @ApiProperty({
    enum: CARE_SERVICE_TYPES,
    description: 'Only PAID_MAINTENANCE has a price above 0',
  })
  serviceType!: CareServiceType;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 300000,
    description:
      'Labour for one. Parts are priced in the proposal. Null: not priced yet, for the staff only.',
  })
  priceVnd!: number | null;

  @ApiProperty({
    example: 3,
    description: 'Working days. 0: while the customer waits.',
  })
  durationDays!: number;

  @ApiProperty({ type: String, nullable: true })
  priceNote!: string | null;
}

export class ManagedCareServiceDto extends CareServiceDto {
  @ApiProperty({ description: 'False: no new proposal can use it' })
  active!: boolean;
}

export class CareServiceParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  serviceId!: string;
}

export class CreateCareServiceBodyDto {
  @ApiProperty({
    maxLength: CODE_LENGTH,
    example: 'PM_POLISH',
    description: 'Letters, digits, `_` and `-`. Saved in capitals.',
  })
  @Trim()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  @MaxLength(CODE_LENGTH)
  code!: string;

  @ApiProperty({ maxLength: NAME_LENGTH, example: 'Đánh bóng và xi lại' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_LENGTH)
  name!: string;

  @ApiProperty({ enum: CARE_SERVICE_TYPES })
  @IsIn(CARE_SERVICE_TYPES)
  serviceType!: CareServiceType;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: PRICE_VND,
    description:
      'Needed for PAID_MAINTENANCE. The other types cost nothing: leave it out or send 0.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(PRICE_VND)
  priceVnd?: number | null;

  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    maximum: DAYS,
    description: 'Working days',
  })
  @IfSent()
  @IsInt()
  @Min(0)
  @Max(DAYS)
  durationDays?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'The customer reads it',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  priceNote?: string | null;
}

export class UpdateCareServiceBodyDto {
  @ApiPropertyOptional({ maxLength: NAME_LENGTH })
  @Trim()
  @IfSent()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: PRICE_VND,
    description: 'PAID_MAINTENANCE only. Never changes what a customer agreed.',
  })
  @IfSent()
  @IsInt()
  @Min(0)
  @Max(PRICE_VND)
  priceVnd?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: DAYS })
  @IfSent()
  @IsInt()
  @Min(0)
  @Max(DAYS)
  durationDays?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'Null removes it',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  priceNote?: string | null;

  @ApiPropertyOptional()
  @IfSent()
  @IsBoolean()
  active?: boolean;
}
