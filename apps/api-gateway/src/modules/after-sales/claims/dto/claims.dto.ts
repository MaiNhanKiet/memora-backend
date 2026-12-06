import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsISO8601,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import {
  CLAIM_CUSTODY_TARGETS,
  CLAIM_DECISIONS,
  CLAIM_QC_DISPOSITIONS,
  CLAIM_QC_RESULTS,
  CLAIM_EVIDENCE_CONTENT_TYPES,
  CLAIM_EVIDENCE_MAX_BYTES,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_STATUSES,
  CLAIM_TRIAGE_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  type ClaimCustodyTarget,
  type ClaimDecision,
  type ClaimQcDisposition,
  type ClaimQcResult,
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

export class RecordClaimIntakeDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and custody event id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    maxLength: 1000,
    description: 'Condition of the ring when received',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  conditionNote!: string;

  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: CLAIM_EVIDENCE_MAX_UPLOADS,
    description:
      'Upload ids from the staff evidence upload route. Each file must already be uploaded. The first one is the custody evidence asset',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CLAIM_EVIDENCE_MAX_UPLOADS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  uploadIds!: string[];

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  stoneCertificateRef?: string;

  @ApiProperty({
    maxLength: 500,
    description: 'How the person who brought the ring was verified',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  identityCheckNote!: string;
}

export class RecordClaimCustodyEventDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and custody event id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ enum: CLAIM_CUSTODY_TARGETS })
  @IsIn(CLAIM_CUSTODY_TARGETS)
  toHolderType!: ClaimCustodyTarget;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Required for JEWELER: the jeweler assigned to the claim Work Order. Not allowed for STORE',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID()
  toHolderUserId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required for JEWELER: a Work Order of this claim',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID()
  workOrderId?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  conditionNote?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  location?: string;
}

export class StartClaimRepairDto {
  @ApiProperty({ format: 'uuid', description: 'Idempotency key' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Production route of the ring template, validated like PRODU-012',
  })
  @IsUUID()
  routeId!: string;

  @ApiProperty({ maxLength: 1000 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}

export class RecordedClaimIntakeDto {
  @ApiProperty({ format: 'uuid' })
  custodyEventId!: string;

  @ApiProperty({ enum: ['INTAKE_RECEIVED', 'RETURN_RECEIVED'] })
  eventType!: string;

  @ApiProperty({ enum: ['STORE'] })
  holder!: string;

  @ApiProperty({ format: 'date-time' })
  receivedAt!: string;
}

export class RecordedClaimCustodyEventDto {
  @ApiProperty({ format: 'uuid' })
  custodyEventId!: string;

  @ApiProperty({ enum: CLAIM_CUSTODY_TARGETS })
  from!: string;

  @ApiProperty({ enum: CLAIM_CUSTODY_TARGETS })
  to!: string;

  @ApiProperty({ format: 'date-time' })
  handoffAt!: string;
}

export class StartedClaimRepairDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderNo!: string;

  @ApiProperty({ format: 'uuid' })
  productionAttemptId!: string;

  @ApiProperty({ enum: ['PLANNED'] })
  status!: string;
}

class ClaimTimelineEventDto {
  @ApiProperty({ format: 'uuid' })
  eventId!: string;

  @ApiProperty()
  eventType!: string;

  @ApiPropertyOptional()
  fromStatus?: string;

  @ApiPropertyOptional()
  toStatus?: string;

  @ApiPropertyOptional()
  decisionCode?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  actorUserId?: string;

  @ApiPropertyOptional()
  reason?: string;

  @ApiPropertyOptional({
    description: 'Customer evidence note or staff condition note',
  })
  note?: string;

  @ApiPropertyOptional()
  identityCheckNote?: string;

  @ApiPropertyOptional()
  stoneCertificateRef?: string;

  @ApiProperty({ type: [ClaimEvidencePhotoDto] })
  photos!: ClaimEvidencePhotoDto[];

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;
}

class ClaimCustodyTimelineEntryDto {
  @ApiProperty({ format: 'uuid' })
  custodyEventId!: string;

  @ApiProperty()
  eventType!: string;

  @ApiPropertyOptional()
  fromHolderType?: string;

  @ApiProperty()
  toHolderType!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  toHolderUserId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  workOrderId?: string;

  @ApiPropertyOptional()
  conditionNote?: string;

  @ApiPropertyOptional()
  location?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  evidenceAssetId?: string;

  @ApiProperty({ format: 'uuid' })
  performedByUserId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  receivedByUserId?: string;

  @ApiProperty({ format: 'date-time' })
  handoffAt!: string;
}

class ClaimWorkOrderTimelineEntryDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderNo!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'uuid' })
  productionAttemptId!: string;

  @ApiProperty()
  attemptNo!: number;

  @ApiProperty({ example: 'AFTER_SALES' })
  attemptType!: string;

  @ApiProperty()
  attemptStatus!: string;

  @ApiPropertyOptional()
  attemptReason?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  jewelerUserId?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  startedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
}

class ClaimQcTimelineEntryDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ format: 'uuid' })
  productionAttemptId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  workOrderId?: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiPropertyOptional()
  disposition?: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiProperty({ format: 'uuid' })
  reviewerUserId!: string;

  @ApiProperty({ format: 'date-time' })
  inspectedAt!: string;
}

class ClaimHandoverTimelineEntryDto {
  @ApiProperty({ format: 'uuid' })
  handoverRecordId!: string;

  @ApiProperty({ format: 'uuid' })
  handoverSessionId!: string;

  @ApiProperty()
  handoverType!: string;

  @ApiProperty()
  handoverScope!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  ringItemId?: string;

  @ApiProperty({ format: 'uuid' })
  handoverActorUserId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;
}

export class ClaimTimelineDto {
  @ApiProperty({ type: ClaimSummaryDto })
  claim!: ClaimSummaryDto;

  @ApiPropertyOptional()
  processingStatus?: string;

  @ApiProperty({ type: [ClaimTimelineEventDto] })
  events!: ClaimTimelineEventDto[];

  @ApiProperty({ type: [ClaimCustodyTimelineEntryDto] })
  custody!: ClaimCustodyTimelineEntryDto[];

  @ApiProperty({ type: [ClaimWorkOrderTimelineEntryDto] })
  workOrders!: ClaimWorkOrderTimelineEntryDto[];

  @ApiProperty({ type: [ClaimQcTimelineEntryDto] })
  qcResults!: ClaimQcTimelineEntryDto[];

  @ApiProperty({ type: [ClaimHandoverTimelineEntryDto] })
  handovers!: ClaimHandoverTimelineEntryDto[];
}

export class AuthorizeClaimRefundDto {
  @ApiProperty({ format: 'uuid', description: 'Idempotency key' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    maxLength: 2000,
    description: 'What the Manager found when inspecting the returned ring',
  })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  inspectionNote!: string;
}

export class AuthorizedClaimRefundDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['REFUND_AUTHORIZED'] })
  processingStatus!: string;

  @ApiProperty({ format: 'date-time' })
  authorizedAt!: string;
}

export class ClaimQcChecklistDto {
  @ApiProperty()
  @IsBoolean()
  design!: boolean;

  @ApiProperty()
  @IsBoolean()
  gemstone!: boolean;

  @ApiProperty()
  @IsBoolean()
  size!: boolean;

  @ApiProperty()
  @IsBoolean()
  finishing!: boolean;

  @ApiProperty()
  @IsBoolean()
  safety!: boolean;
}

export class RecordClaimQcDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and QC result id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ enum: CLAIM_QC_RESULTS })
  @IsIn(CLAIM_QC_RESULTS)
  result!: ClaimQcResult;

  @ApiProperty({
    type: ClaimQcChecklistDto,
    description: 'PASS needs every mark true; FAIL needs at least one false',
  })
  @ValidateNested()
  @Type(() => ClaimQcChecklistDto)
  checklist!: ClaimQcChecklistDto;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Required when FAIL' })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    enum: CLAIM_QC_DISPOSITIONS,
    description: 'Required when FAIL. Only REWORK is supported in this phase',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(CLAIM_QC_DISPOSITIONS)
  disposition?: ClaimQcDisposition;

  @ApiPropertyOptional({
    type: [String],
    maxItems: CLAIM_EVIDENCE_MAX_UPLOADS,
    description:
      'Required (at least one) when FAIL. Upload ids from the staff evidence upload route',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CLAIM_EVIDENCE_MAX_UPLOADS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  uploadIds?: string[];
}

export class RecordedClaimQcDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ enum: CLAIM_QC_RESULTS })
  result!: string;

  @ApiProperty({ enum: CLAIM_STATUSES })
  claimStatus!: string;
}

export class CreateClaimHandbackSessionDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and session id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ maxLength: 150 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  recipientName!: string;
}

export class ClaimHandbackSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class CloseClaimDto {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedDecisionVersion?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;

  @ApiProperty({ format: 'uuid', description: 'Idempotency key' })
  @IsUUID('4')
  requestId!: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description:
      'For a RETURN claim: what happens to the ring (keep in stock or scrap)',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  closingNote?: string;

  @ApiPropertyOptional({
    maxLength: 120,
    description:
      'Required for a RETURN claim: the bank transfer reference of the refund',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  refundTransactionRef?: string;
}

export class ClosedClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['CLOSED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  closedAt!: string;
}

export class OwnClaimHandbackSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['CREATED', 'VERIFIED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({
    description: 'Live QR token, only while the session is CREATED',
  })
  qrToken?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;
}
