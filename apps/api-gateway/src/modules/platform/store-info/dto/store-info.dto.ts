import { ApiProperty } from '@nestjs/swagger';
import { STORE_HOURS } from '@app/contracts';

export class StoreHoursDto {
  @ApiProperty({
    type: [Number],
    example: STORE_HOURS.WEEKDAYS,
    description: '1 is Monday, 7 is Sunday',
  })
  weekdays!: number[];

  @ApiProperty({ example: STORE_HOURS.OPENS_AT })
  opensAt!: string;

  @ApiProperty({ example: STORE_HOURS.CLOSES_AT })
  closesAt!: string;
}

export class StoreInfoDto {
  @ApiProperty({ example: 'Memora' })
  name!: string;

  @ApiProperty()
  address!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '0900000000',
    description: 'Null: the store has not given one, so show none',
  })
  phone!: string | null;

  @ApiProperty({ type: StoreHoursDto, description: 'Vietnam time' })
  hours!: StoreHoursDto;

  @ApiProperty({
    type: [String],
    format: 'date',
    example: ['2027-04-30'],
    description: 'Days from today on when the store is closed besides',
  })
  holidays!: string[];
}
