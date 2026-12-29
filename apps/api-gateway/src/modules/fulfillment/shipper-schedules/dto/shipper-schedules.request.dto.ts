import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  SHIPPER_SCHEDULE_LIMITS,
  WORK_SHIFTS,
  type WorkShift,
} from '@app/contracts';

const { DAYS, REASON_LENGTH } = SHIPPER_SCHEDULE_LIMITS;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WEEK = 7;

export class ListShipperSchedulesQueryDto {
  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-11',
    description: 'The first day. Without it: today.',
  })
  @IsOptional()
  @Matches(DAY)
  from?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: DAYS, default: WEEK })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(DAYS)
  days: number = WEEK;
}

export class ShipperParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  shipperUserId!: string;
}

export class ShipperDayParamDto extends ShipperParamDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  @Matches(DAY)
  date!: string;
}

export class WeekdayShiftBodyDto {
  @ApiProperty({
    minimum: 1,
    maximum: WEEK,
    description: '1 is Monday, 7 is Sunday',
  })
  @IsInt()
  @Min(1)
  @Max(WEEK)
  weekday!: number;

  @ApiProperty({
    enum: WORK_SHIFTS,
    description: 'ALL_DAY: a trip in the morning and one in the afternoon',
  })
  @IsIn(WORK_SHIFTS)
  shift!: WorkShift;
}

export class SetWeeklyScheduleBodyDto {
  @ApiProperty({
    format: 'date',
    example: '2027-01-11',
    description: 'From tomorrow on',
  })
  @Matches(DAY)
  effectiveFrom!: string;

  @ApiProperty({
    type: WeekdayShiftBodyDto,
    isArray: true,
    minItems: WEEK,
    maxItems: WEEK,
    description: 'All seven weekdays',
  })
  @IsArray()
  @ArrayMinSize(WEEK)
  @ArrayMaxSize(WEEK)
  @ArrayUnique((day?: WeekdayShiftBodyDto) => day?.weekday)
  @ValidateNested({ each: true })
  @Type(() => WeekdayShiftBodyDto)
  days!: WeekdayShiftBodyDto[];
}

export class SetSpecialDayBodyDto {
  @ApiProperty({ enum: WORK_SHIFTS })
  @IsIn(WORK_SHIFTS)
  shift!: WorkShift;

  @ApiProperty({ maxLength: REASON_LENGTH, example: 'Nghỉ phép' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(REASON_LENGTH)
  reason!: string;
}
