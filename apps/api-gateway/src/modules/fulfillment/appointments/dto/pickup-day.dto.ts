import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { PICKUP_DAY_MAX_LIMIT } from '@app/contracts';

export class ListPickupDayQueryDto {
  @ApiProperty({
    format: 'date',
    description: 'Pickup date (Vietnam calendar day)',
  })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date!: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: PICKUP_DAY_MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PICKUP_DAY_MAX_LIMIT)
  limit?: number;
}

export class PickupDayItemDto {
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'ORD-20261211-0001' })
  orderNo!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ enum: ['SCHEDULED', 'COMPLETED'] })
  appointmentStatus!: string;

  @ApiProperty({ example: 1 })
  ringCount!: number;

  @ApiProperty({ description: 'The order is READY_FOR_HANDOVER' })
  readyForPickup!: boolean;

  @ApiProperty({ description: 'The final payment is satisfied' })
  fullyPaid!: boolean;

  @ApiProperty()
  invoiceIssued!: boolean;

  @ApiProperty({
    example: 'NONE',
    description:
      'NONE, or the latest pickup handover session status (CREATED, VERIFIED, COMPLETED…)',
  })
  handoverStatus!: string;

  @ApiProperty({
    description: 'An open order cancellation blocks the handover',
  })
  pickupBlocked!: boolean;

  @ApiProperty({ example: 'READY_FOR_HANDOVER' })
  orderStatus!: string;

  @ApiProperty({
    description:
      'False when the order service did not answer for this row (order fields empty)',
  })
  orderKnown!: boolean;
}

export class PickupDayDto {
  @ApiProperty({ type: [PickupDayItemDto] })
  items!: PickupDayItemDto[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 3 })
  total!: number;
}
