import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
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
  CLAIM_DECISIONS,
  CLAIM_EVIDENCE_CONTENT_TYPES,
  CLAIM_EVIDENCE_MAX_BYTES,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_STATUSES,
  CLAIM_TRIAGE_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  type ClaimDecision,
  type ClaimEvidenceContentType,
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

export class AdminSubmitClaimDto extends SubmitOwnClaimDto {
  @ApiProperty({
    maxLength: 500,
    description:
      'How the staff member verified the customer at the Store. Stored in the creation event',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  customerVerificationNote!: string;
}

export class CancelOwnClaimDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason?: string;
}

export class InitiateClaimEvidenceUploadDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Becomes the uploadId. Repeating it signs the same upload again',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ enum: CLAIM_EVIDENCE_CONTENT_TYPES })
  @IsIn(CLAIM_EVIDENCE_CONTENT_TYPES)
  contentType!: ClaimEvidenceContentType;

  @ApiProperty({ minimum: 1, maximum: CLAIM_EVIDENCE_MAX_BYTES })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CLAIM_EVIDENCE_MAX_BYTES)
  byteSize!: number;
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
    description: 'Text evidence. Required when no uploadIds are sent',
  })
  @ValidateIf(
    (dto: AddOwnClaimEvidenceDto) =>
      dto.uploadIds === undefined || dto.evidenceNote !== undefined,
  )
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  evidenceNote?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: CLAIM_EVIDENCE_MAX_UPLOADS,
    description:
      'Upload ids returned by the evidence upload route. Each file must already be uploaded',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CLAIM_EVIDENCE_MAX_UPLOADS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  uploadIds?: string[];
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

  @ApiProperty({
    minimum: 0,
    description:
      'evidenceRevision the staff member saw. A different current value answers 409 EVIDENCE_CHANGED',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedEvidenceRevision!: number;
}

export class DecideClaimDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and decision id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedEvidenceRevision!: number;

  @ApiProperty({ enum: CLAIM_DECISIONS })
  @IsIn(CLAIM_DECISIONS)
  decision!: ClaimDecision;

  @ApiProperty({ maxLength: 2000 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason!: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'Required for RETURN after the 7 day window: why warranty repair cannot fix the issue',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  policyBasis?: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Required for REQUEST_INFO: what the customer must add',
  })
  @ValidateIf(
    (dto: DecideClaimDto) =>
      dto.decision === 'REQUEST_INFO' || dto.requiredInfo !== undefined,
  )
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  requiredInfo?: string;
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

  @ApiPropertyOptional({
    description: 'Number of evidence additions so far (AFTER-004 response)',
  })
  evidenceRevision?: number;
}

class ClaimEvidencePhotoDto {
  @ApiProperty({ format: 'uuid' })
  uploadId!: string;

  @ApiProperty({ enum: CLAIM_EVIDENCE_CONTENT_TYPES })
  contentType!: string;

  @ApiProperty({ description: 'Presigned GET URL, valid 300 seconds' })
  url!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

class ClaimEvidenceNoteDto {
  @ApiProperty({ format: 'uuid' })
  evidenceId!: string;

  @ApiProperty({ description: 'Empty when the evidence has photos only' })
  evidenceNote!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: [ClaimEvidencePhotoDto] })
  photos!: ClaimEvidencePhotoDto[];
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

export class SubmittedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty()
  claimNo!: string;

  @ApiProperty({
    enum: ['DECISION_PENDING'],
    description:
      'Automatic triage moves a new claim from SUBMITTED to DECISION_PENDING. claimType stays the customer request',
  })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;

  @ApiPropertyOptional({ type: ClaimEligibilityPreviewDto })
  eligibility?: ClaimEligibilityPreviewDto;
}

export class CancelledClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['CANCELLED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  cancelledAt!: string;
}

export class InitiatedClaimEvidenceUploadDto {
  @ApiProperty({ format: 'uuid' })
  uploadId!: string;

  @ApiProperty({
    description: 'Presigned PUT URL. A credential: never log or store it',
  })
  uploadUrl!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Headers the PUT request must send',
  })
  uploadHeaders!: Record<string, string>;

  @ApiProperty({
    format: 'date-time',
    description: 'The URL lives 300 seconds',
  })
  expiresAt!: string;
}

export class OwnClaimDetailsDto {
  @ApiProperty({ type: ClaimSummaryDto })
  summary!: ClaimSummaryDto;

  @ApiPropertyOptional({ format: 'uuid' })
  handbackSessionId?: string;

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

  @ApiProperty({
    description:
      'Number of evidence additions (EVIDENCE_ADDED events). Staff decisions echo it',
  })
  evidenceRevision!: number;

  @ApiPropertyOptional({
    description:
      'What the Manager asked for, while the status is NEED_MORE_INFO',
  })
  requiredInfo?: string;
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

  @ApiProperty({
    description: 'Echo it as expectedEvidenceRevision on AFTER-007/008',
  })
  evidenceRevision!: number;
}

export class TriagedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['DECISION_PENDING'] })
  status!: string;

  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  proposedClaimType!: string;

  @ApiProperty({ format: 'date-time' })
  triagedAt!: string;
}

export class DecidedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: CLAIM_STATUSES })
  status!: string;

  @ApiProperty({ enum: PHYSICAL_CLAIM_TYPES })
  claimType!: string;

  @ApiProperty({ format: 'uuid' })
  decisionId!: string;

  @ApiProperty({ format: 'date-time' })
  decidedAt!: string;
}

class ClaimWarrantyEligibilityDto {
  @ApiProperty({ format: 'date-time' })
  until!: string;

  @ApiProperty()
  coveredAtSubmission!: boolean;
}

class ClaimDirectReturnEligibilityDto {
  @ApiProperty({ format: 'date-time' })
  until!: string;

  @ApiProperty()
  openAtSubmission!: boolean;
}

class ClaimPlanPeriodDto {
  @ApiProperty({ format: 'date-time' })
  startsAt!: string;

  @ApiProperty({ format: 'date-time' })
  endsAt!: string;

  @ApiProperty()
  used!: number;

  @ApiProperty()
  limit!: number;
}

class ClaimPlanEligibilityDto {
  @ApiProperty()
  planCode!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  endsAt?: string;

  @ApiPropertyOptional({ type: ClaimPlanPeriodDto })
  currentPeriod?: ClaimPlanPeriodDto;

  @ApiProperty()
  usableAtSubmission!: boolean;
}

export class ClaimEligibilityDto {
  @ApiProperty({ format: 'date-time' })
  handedOverAt!: string;

  @ApiProperty({ type: ClaimWarrantyEligibilityDto })
  warranty!: ClaimWarrantyEligibilityDto;

  @ApiProperty({ type: ClaimDirectReturnEligibilityDto })
  directReturn!: ClaimDirectReturnEligibilityDto;

  @ApiProperty({
    type: ClaimPlanEligibilityDto,
    nullable: true,
    description: 'null when the ring has no maintenance plan',
  })
  plan!: ClaimPlanEligibilityDto | null;
}
