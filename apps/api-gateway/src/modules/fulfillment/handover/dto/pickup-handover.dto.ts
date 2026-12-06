import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreatePickupSessionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;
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

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Set for an AFTER_SALES_RETURN session of a claim (AFTER-024)',
  })
  claimId?: string;
}

export class PickupReceiptDto {
  @ApiProperty({ format: 'uuid' })
  handoverId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiProperty({ enum: ['COMPLETED'] })
  orderStatus!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Set when a claim ring was handed back: the sales order is not changed',
  })
  claimId?: string;
}

export class PickupProgressDto {
  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  sessionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  handoverId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
}
