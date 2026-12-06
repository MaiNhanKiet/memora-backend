import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  DELIVERY_FOLLOW_UP_OUTCOMES,
  type DeliveryFollowUpOutcome,
} from '@app/contracts';

export class RecordDeliveryFollowUpDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ enum: DELIVERY_FOLLOW_UP_OUTCOMES })
  @IsIn(DELIVERY_FOLLOW_UP_OUTCOMES)
  outcome!: DeliveryFollowUpOutcome;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DeliveryFollowUpDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ enum: ['AWAITING_DATE', 'NEEDS_DATE_CONTACT'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  dueAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  lastContactAt?: string;

  @ApiPropertyOptional({ enum: DELIVERY_FOLLOW_UP_OUTCOMES })
  lastOutcome?: DeliveryFollowUpOutcome;
}
