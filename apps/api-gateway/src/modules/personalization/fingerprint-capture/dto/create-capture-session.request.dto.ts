import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export const DEVICE_CODE_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export class CreateCaptureSessionRequestDto {
  @ApiProperty({
    description: 'Accepted FINGERPRINT_PROCESSING consent of the order',
    format: 'uuid',
  })
  @IsUUID('all')
  consentId!: string;

  @ApiProperty({
    description: 'Registered capture device code',
    example: 'store-hcm-01',
    maxLength: 80,
    pattern: DEVICE_CODE_PATTERN.source,
  })
  @IsString()
  @Matches(DEVICE_CODE_PATTERN)
  deviceCode!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Idempotency key. The same requestId with the same data returns the same session and publishes no new start command; the same requestId with other data is 409 REQUEST_ID_IN_USE.',
  })
  @IsOptional()
  @IsUUID('all')
  requestId?: string;
}

export class NextCaptureAttemptRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Idempotency key. The same requestId on the same session returns the session and publishes no new next command; on another session it is 409 REQUEST_ID_IN_USE.',
  })
  @IsOptional()
  @IsUUID('all')
  requestId?: string;
}
