import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';

const DATE_PATTERN = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export class ListDeliveryCouriersQueryDto {
  @ApiProperty({
    format: 'date',
    description: 'Trip date (Vietnam calendar day)',
  })
  @Matches(DATE_PATTERN)
  @IsISO8601({ strict: true })
  date!: string;
}

export class DeliveryCourierDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Use as shipperId when creating a trip',
  })
  courierId!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  displayName!: string;

  @ApiProperty({
    description:
      'Same rule as trip creation: ACTIVE account with the DELIVERY_STAFF role and DELIVERY_ACCEPT',
  })
  eligible!: boolean;

  @ApiProperty({
    description:
      'A courier has at most one non-cancelled trip per day: true means a new trip for this date is refused',
  })
  hasTripOnDate!: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The trip of that date, when there is one',
  })
  tripId?: string;

  @ApiPropertyOptional({ example: 'DRAFT' })
  tripStatus?: string;

  @ApiProperty({
    example: 3,
    description: 'Stops on the trip of that date (0 without a trip)',
  })
  activeDeliveries!: number;
}

export class DeliveryCouriersDto {
  @ApiProperty({ type: [DeliveryCourierDto] })
  couriers!: DeliveryCourierDto[];
}
