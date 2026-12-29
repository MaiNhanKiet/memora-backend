import { ApiProperty } from '@nestjs/swagger';
import { WORK_SHIFTS, type WorkShift } from '@app/contracts';

export class WeekdayShiftDto {
  @ApiProperty({ description: '1 is Monday, 7 is Sunday', example: 1 })
  weekday!: number;

  @ApiProperty({ enum: WORK_SHIFTS })
  shift!: WorkShift;
}

export class WeeklyScheduleDto {
  @ApiProperty({ format: 'date', example: '2027-01-11' })
  effectiveFrom!: string;

  @ApiProperty({ type: WeekdayShiftDto, isArray: true })
  days!: WeekdayShiftDto[];
}

export class ShipperDayDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  date!: string;

  @ApiProperty({ description: '1 is Monday, 7 is Sunday', example: 5 })
  weekday!: number;

  @ApiProperty({ enum: WORK_SHIFTS })
  shift!: WorkShift;

  @ApiProperty({
    description: 'A shift of this one day, which wins over the weekly schedule',
  })
  isSpecial!: boolean;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Of a special day',
  })
  reason!: string | null;

  @ApiProperty({
    description: 'The shop delivers nothing on this day, whoever works',
  })
  isHoliday!: boolean;
}

export class ShipperScheduleDto {
  @ApiProperty({ format: 'uuid' })
  shipperUserId!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({
    type: WeeklyScheduleDto,
    isArray: true,
    description:
      'In force on the first of `days`, then those to come. Empty: the shipper does not work.',
  })
  weekly!: WeeklyScheduleDto[];

  @ApiProperty({
    type: ShipperDayDto,
    isArray: true,
    description: 'What each day really is',
  })
  days!: ShipperDayDto[];
}
