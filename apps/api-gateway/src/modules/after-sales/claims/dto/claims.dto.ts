import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  Equals,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CLAIM_STATUSES,
  CLAIM_TRIAGE_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  type ClaimStatus,
  type ClaimTriageStatus,
  type PhysicalClaimType,
} from '@app/contracts';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class SubmitOwnClaimDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  @IsIn(PHYSICAL_CLAIM_TYPES)
  claimType!: PhysicalClaimType;

  @ApiProperty({ maxLength: 80 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  issueCategory!: string;

  @ApiProperty({ maxLength: 2000 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  discoveredAt?: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  requestedResolution?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  evidenceNote?: string;
}

export class SubmitClaimOnBehalfDto extends SubmitOwnClaimDto {
  @ApiProperty({ example: true })
  @Equals(true)
  customerVerifiedInStore!: boolean;
}

class ClaimPageQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 2147483647, default: 1 })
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

export class ListOwnClaimsQueryDto extends ClaimPageQueryDto {
  @ApiPropertyOptional({ enum: CLAIM_STATUSES })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(CLAIM_STATUSES)
  status?: ClaimStatus;
}

export class ListClaimQueueQueryDto extends ClaimPageQueryDto {
  @ApiPropertyOptional({ enum: CLAIM_TRIAGE_STATUSES })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(CLAIM_TRIAGE_STATUSES)
  status?: ClaimTriageStatus;

  @ApiPropertyOptional({ enum: PHYSICAL_CLAIM_TYPES })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(PHYSICAL_CLAIM_TYPES)
  type?: PhysicalClaimType;
}

export class AddOwnClaimEvidenceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Text evidence for the claim',
  })
  @Transform(trimText)
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  evidenceNote?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 5 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  photoIds?: string[];
}

export class TriageClaimDto {
  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  @IsIn(PHYSICAL_CLAIM_TYPES)
  proposedClaimType!: PhysicalClaimType;

  @ApiProperty({ maxLength: 1000 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({ type: Number, minimum: 0 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  expectedEvidenceRevision?: number;
}

export class SubmittedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty()
  claimNo!: string;

  @ApiProperty({ enum: ['SUBMITTED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;
}

export class ClaimSummaryDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty()
  claimNo!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  claimType!: string;

  @ApiProperty({ enum: CLAIM_STATUSES })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;
}

export class ClaimEvidenceReceiptDto {
  @ApiProperty({ format: 'uuid' })
  evidenceId!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

class ClaimEvidenceNoteDto extends ClaimEvidenceReceiptDto {
  @ApiProperty()
  evidenceNote!: string;
}

class ClaimStatusEntryDto {
  @ApiProperty({ enum: CLAIM_STATUSES })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;
}

class ClaimEligibilityPreviewDto {
  @ApiProperty({ format: 'date-time' })
  warrantyUntil!: string;

  @ApiProperty()
  withinWarrantyWindow!: boolean;

  @ApiProperty({ format: 'date-time' })
  directReturnUntil!: string;

  @ApiProperty()
  withinDirectReturnWindow!: boolean;

  @ApiProperty({ enum: ['NOT_EVALUATED'] })
  maintenancePlanCoverage!: string;
}

export class OwnClaimDetailsDto {
  @ApiProperty({ type: ClaimSummaryDto })
  summary!: ClaimSummaryDto;

  @ApiProperty()
  issueCategory!: string;

  @ApiProperty()
  description!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  discoveredAt?: string;

  @ApiPropertyOptional()
  requestedResolution?: string;

  @ApiProperty({ format: 'date-time' })
  handedOverAt!: string;

  @ApiProperty({ type: [ClaimStatusEntryDto] })
  timeline!: ClaimStatusEntryDto[];

  @ApiProperty({ type: [ClaimEvidenceNoteDto] })
  evidence!: ClaimEvidenceNoteDto[];

  @ApiPropertyOptional({ type: ClaimEligibilityPreviewDto })
  eligibility?: ClaimEligibilityPreviewDto;

  @ApiProperty({ type: Number, minimum: 0 })
  evidenceRevision!: number;

  @ApiPropertyOptional({ format: 'uuid' })
  handbackSessionId?: string;
}

export class ClaimQueueItemDto {
  @ApiProperty({ type: ClaimSummaryDto })
  summary!: ClaimSummaryDto;

  @ApiProperty()
  issueCategory!: string;

  @ApiProperty()
  description!: string;

  @ApiPropertyOptional()
  latestEvidenceNote?: string;

  @ApiProperty({ type: Number, minimum: 0 })
  evidenceRevision!: number;
}

export class TriagedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['TRIAGE_PENDING'] })
  status!: string;

  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  proposedClaimType!: string;

  @ApiProperty({ format: 'date-time' })
  triagedAt!: string;
}
