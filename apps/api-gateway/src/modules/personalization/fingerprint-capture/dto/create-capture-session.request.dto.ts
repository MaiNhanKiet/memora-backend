import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  CATALOG_CODE_PATTERN,
  CATALOG_LIMITS,
  PRINT_CAPTURE_LIMITS,
} from '@app/contracts';

export const DEVICE_CODE_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export class CaptureEngravingBodyDto {
  @ApiProperty({ format: 'uuid', description: 'A ring of the order' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({
    example: 'INNER_PRINT',
    description: 'Of a FINGERPRINT engraving that is not confirmed',
  })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  zoneCode!: string;
}

export class CreateCaptureSessionRequestDto {
  @ApiProperty({
    type: [CaptureEngravingBodyDto],
    minItems: 1,
    maxItems: PRINT_CAPTURE_LIMITS.ENGRAVINGS,
    description: 'All of them get the one print of this session',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PRINT_CAPTURE_LIMITS.ENGRAVINGS)
  @ValidateNested({ each: true })
  @Type(() => CaptureEngravingBodyDto)
  engravings!: CaptureEngravingBodyDto[];

  @ApiProperty({
    description: 'Registered capture device code',
    example: 'store-hcm-01',
    maxLength: 80,
    pattern: DEVICE_CODE_PATTERN.source,
  })
  @IsString()
  @Matches(DEVICE_CODE_PATTERN)
  deviceCode!: string;

  @ApiProperty({
    example: 'v1',
    description:
      '`consentPolicyVersion` of `GET /personalization/policies/current` the customer has just read',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  consentVersion!: string;

  @ApiProperty({
    description: 'The customer agreed, in front of the staff, before the scan',
  })
  @IsBoolean()
  consentAccepted!: boolean;

  @ApiProperty({
    format: 'uuid',
    description:
      'Made by the client. The same id with the same body gives the same session and does not start the device again.',
  })
  @IsUUID()
  requestId!: string;
}

export class NextCaptureAttemptRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Made by the client. The same id again in this session does not ask the device again.',
  })
  @IsOptional()
  @IsUUID()
  requestId?: string;
}
