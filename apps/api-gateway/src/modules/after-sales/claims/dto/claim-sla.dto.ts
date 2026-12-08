import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CLAIM_SLA_MILESTONE_CODES,
  type ClaimSlaMilestoneCode,
} from '@app/contracts';
import { ClaimSlaMilestoneDto } from './claims.dto';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export const HOLIDAY_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class ClaimSlaMilestoneParamDto {
  @ApiProperty({ enum: CLAIM_SLA_MILESTONE_CODES })
  @IsIn(CLAIM_SLA_MILESTONE_CODES)
  milestone!: ClaimSlaMilestoneCode;
}

export class PauseClaimSlaDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    description:
      'Why the milestone waits for the customer (more information, ring shipment, quote payment)',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class CreateBusinessHolidayDto {
  @ApiProperty({
    example: '2027-01-01',
    description: 'Asia/Ho_Chi_Minh calendar date',
  })
  @Matches(HOLIDAY_DATE_REGEX)
  date!: string;

  @ApiProperty({ maxLength: 150 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;
}

export class BusinessHolidayDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2027-01-01' })
  date!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'uuid' })
  createdByUserId!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class DeletedBusinessHolidayDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2027-01-01' })
  date!: string;
}

export { ClaimSlaMilestoneDto };
