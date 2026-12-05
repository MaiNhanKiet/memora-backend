import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CHANGE_REQUEST_DECISIONS,
  CHANGE_REQUEST_STATUSES,
  type ChangeRequestDecision,
  type ChangeRequestStatus,
} from '@app/contracts';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateChangeRequestRequestDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 1000,
    description: 'Why the customer wants to change the submitted design.',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { note: 'Move the fingerprint closer to the edge' },
    description:
      'Free-form JSON object describing the wanted changes. Must not be empty (INVALID_REQUESTED_CHANGES).',
  })
  @IsObject()
  requestedChanges!: Record<string, unknown>;
}

export class ListChangeRequestsQueryDto {
  @ApiPropertyOptional({
    enum: CHANGE_REQUEST_STATUSES,
    default: 'SUBMITTED',
  })
  @IsOptional()
  @IsIn(CHANGE_REQUEST_STATUSES)
  status?: ChangeRequestStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only change requests of this order.',
  })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class DecideChangeRequestRequestDto {
  @ApiProperty({ enum: CHANGE_REQUEST_DECISIONS })
  @IsIn(CHANGE_REQUEST_DECISIONS)
  decision!: ChangeRequestDecision;

  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 1000,
    description: 'Required (1..1000 characters) for REJECT.',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note?: string;
}

export class ChangeRequestResponseDto {
  @ApiProperty({ format: 'uuid' })
  changeRequestId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Current version when the request was made (server-derived).',
  })
  fromVersionId!: string;

  @ApiProperty({ enum: CHANGE_REQUEST_STATUSES })
  status!: string;

  @ApiProperty()
  reason!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  requestedChanges!: Record<string, unknown>;

  @ApiProperty({ format: 'date-time' })
  requestedAt!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  reviewedByUserId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  reviewedAt?: string;

  @ApiPropertyOptional()
  decisionNote?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'New ring item version created when the request was APPLIED.',
  })
  createdVersionId?: string;
}
