import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  UNCLAIMED_CASE_DECISIONS,
  UNCLAIMED_CASE_DISPOSITIONS,
  UNCLAIMED_REMINDER_TYPES,
  type UnclaimedCaseDecisionCode,
  type UnclaimedCaseDisposition,
  type UnclaimedCaseState,
  type UnclaimedReminderType,
} from '@app/contracts';

export class ListUnclaimedCasesQueryDto {
  @ApiPropertyOptional({
    enum: ['OPEN', 'EXTENDED', 'all'],
    default: 'all',
    description:
      'all = OPEN and EXTENDED. Cancelled or handed over cases are not listed.',
  })
  @IsOptional()
  @IsIn(['OPEN', 'EXTENDED', 'all'])
  state?: 'OPEN' | 'EXTENDED' | 'all';

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class DecideUnclaimedCaseDto {
  @ApiProperty({ enum: UNCLAIMED_CASE_DECISIONS })
  @IsIn(UNCLAIMED_CASE_DECISIONS)
  decision!: UnclaimedCaseDecisionCode;

  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'EXTEND only, required: new deadline, after now and at most 30 days from now',
  })
  @ValidateIf(
    (body: DecideUnclaimedCaseDto, value: unknown) =>
      body.decision === 'EXTEND' || value !== undefined,
  )
  @IsISO8601({ strict: true })
  extendedUntil?: string;

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'CANCEL only: actual expense to deduct, never above what the customer paid',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  approvedCost?: number;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'CANCEL only: required when approvedCost is above 0',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  costEvidence?: string;

  @ApiPropertyOptional({
    enum: UNCLAIMED_CASE_DISPOSITIONS,
    description:
      'CANCEL only, required: audit note for the ring. No inventory movement is created.',
  })
  @ValidateIf(
    (body: DecideUnclaimedCaseDto, value: unknown) =>
      body.decision === 'CANCEL' || value !== undefined,
  )
  @IsIn(UNCLAIMED_CASE_DISPOSITIONS)
  disposition?: UnclaimedCaseDisposition;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Idempotency key: repeat the same value to retry safely',
  })
  @IsOptional()
  @IsUUID()
  requestId?: string;
}

export class UnclaimedCaseDecisionDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;
  @ApiProperty({ enum: UNCLAIMED_CASE_DECISIONS })
  decision!: UnclaimedCaseDecisionCode;
  @ApiProperty()
  reason!: string;
  @ApiProperty({ format: 'date-time' })
  decidedAt!: string;
  @ApiProperty({ format: 'uuid' })
  decidedByUserId!: string;
  @ApiPropertyOptional({ format: 'date-time' })
  extendedUntil?: string;
  @ApiPropertyOptional({ enum: UNCLAIMED_CASE_DISPOSITIONS })
  disposition?: UnclaimedCaseDisposition;
}

export class UnclaimedCaseReminderDto {
  @ApiProperty({ enum: UNCLAIMED_REMINDER_TYPES })
  type!: UnclaimedReminderType;
  @ApiProperty({ format: 'date-time' })
  sentAt!: string;
}

export class UnclaimedCaseDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiPropertyOptional()
  orderNumber?: string;
  @ApiProperty({ format: 'date-time' })
  openedAt!: string;
  @ApiProperty({ enum: ['OPEN', 'EXTENDED'] })
  state!: UnclaimedCaseState;
  @ApiPropertyOptional({ type: UnclaimedCaseDecisionDto })
  latestDecision?: UnclaimedCaseDecisionDto;
  @ApiPropertyOptional({ format: 'date-time' })
  readyEmailSentAt?: string;
  @ApiPropertyOptional()
  orderStatus?: string;
  @ApiPropertyOptional()
  fullyPaid?: boolean;
  @ApiProperty({
    type: [UnclaimedCaseReminderDto],
    description: 'Reminders already processed for the case, oldest first',
  })
  reminders!: UnclaimedCaseReminderDto[];
}

export class UnclaimedCaseDecisionResultDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty({ enum: ['OPEN', 'EXTENDED', 'CANCELLED', 'CLOSED'] })
  state!: UnclaimedCaseState;
  @ApiProperty({ type: UnclaimedCaseDecisionDto })
  decision!: UnclaimedCaseDecisionDto;
  @ApiPropertyOptional({ format: 'uuid' })
  cancellationRequestId?: string;
  @ApiPropertyOptional()
  cancellationStatus?: string;
}
