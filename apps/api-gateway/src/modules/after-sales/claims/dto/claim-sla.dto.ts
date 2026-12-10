import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsUUID,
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

export class CreatedBusinessHolidayDto extends BusinessHolidayDto {
  @ApiProperty({
    example: 0,
    description:
      'Home deliveries already SCHEDULED on that date. They are not cancelled; the Manager moves them.',
  })
  affectedDeliveryCount!: number;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Order ids of those deliveries (oldest booking first). Order numbers are not available in Operations.',
  })
  affectedOrderIds!: string[];

  @ApiProperty({
    example: 0,
    description:
      'Store-pickup appointments already SCHEDULED on that date. They are not cancelled; the Manager contacts the customers.',
  })
  affectedPickupCount!: number;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Order ids of those pickup appointments (oldest booking first).',
  })
  affectedPickupOrderIds!: string[];
}

export class DeletedBusinessHolidayDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2027-01-01' })
  date!: string;
}

export class UpdateClaimTargetCompletionDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key of this change',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-24T17:00:00+07:00',
    description:
      'New target completion: ISO-8601 with offset, later than now and at most 365 days ahead',
  })
  @IsISO8601({ strict: true })
  targetCompletionAt!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    description: 'Why the date changes (audited)',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ClaimTargetCompletionDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ format: 'date-time' })
  targetCompletionAt!: string;

  @ApiProperty({
    type: ClaimSlaMilestoneDto,
    required: false,
    description:
      'COMPLETION milestone after the change; absent until the SLA scan (every 15 minutes) has created it',
  })
  completion?: ClaimSlaMilestoneDto;
}

export { ClaimSlaMilestoneDto };
