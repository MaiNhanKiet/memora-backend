import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import { DELIVERY_SHIFTS, type DeliveryShift } from '@app/contracts';

export class ChooseDeliveryDayBodyDto {
  @ApiProperty({
    format: 'date',
    example: '2027-01-15',
    description: 'A `date` of `GET /orders/:orderId/delivery-slots`',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  deliveryDate!: string;

  @ApiProperty({
    enum: DELIVERY_SHIFTS,
    description: 'ALL_DAY: in the morning or in the afternoon',
  })
  @IsIn(DELIVERY_SHIFTS)
  shift!: DeliveryShift;
}
