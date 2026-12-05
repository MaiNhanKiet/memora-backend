import { ApiProperty } from '@nestjs/swagger';
import {
  IsISO8601,
  IsNotEmpty,
  IsString,
  MaxLength,
  IsUUID,
} from 'class-validator';

export class AllocateInventoryBodyDto {
  @ApiProperty({
    description: 'Production attempt ID binding this allocation',
    example: '44444444-4444-4444-4444-444444444444',
  })
  @IsUUID()
  productionAttemptId!: string;
}

export class ExtendCertifiedGemstoneReservationDto {
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  requestedExpiresAt!: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  expectedExpiresAt!: string;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
