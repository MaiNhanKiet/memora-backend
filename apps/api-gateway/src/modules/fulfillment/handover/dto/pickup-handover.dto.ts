import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PickupAppointmentDto } from '../../appointments/dto/pickup-appointment.dto';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreatePickupSessionDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  claimId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expectedSessionId?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class PickupSessionScopeQueryDto {
  @ApiPropertyOptional({ enum: ['AFTER_SALES'] })
  @IsOptional()
  @IsIn(['AFTER_SALES'])
  scope?: 'AFTER_SALES';
}

export class VerifyPickupRecipientDto {
  @ApiProperty({ description: 'One-time token read from the customer QR' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  qrToken!: string;
}

export class CompletePickupDto {
  @ApiProperty({
    type: 'array',
    minItems: 1,
    maxItems: 2,
    items: { type: 'string', format: 'uuid' },
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ringItemIds!: string[];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class PickupSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({
    description: 'Live QR available only to the signed-in order owner',
  })
  qrToken?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verificationExpiresAt?: string;
}

export class PickupReceiptDto {
  @ApiProperty({ format: 'uuid' })
  handoverId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiProperty({ enum: ['COMPLETED'] })
  orderStatus!: string;
}

export class PickupProgressDto {
  @ApiProperty()
  orderStatus!: string;
  @ApiProperty()
  handoverStatus!: string;
  @ApiPropertyOptional()
  benefitActivationStatus?: string;
  @ApiPropertyOptional({ type: PickupAppointmentDto })
  appointment?: PickupAppointmentDto;
  @ApiProperty({ type: [String] })
  availablePickupDates!: string[];
  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  sessionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  handoverId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
}
