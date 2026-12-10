import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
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
} from 'class-validator';
import {
  CLAIM_EVIDENCE_CONTENT_TYPES,
  CLAIM_EVIDENCE_MAX_BYTES,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_STATUSES,
  CLAIM_QUEUE_FILTER_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  CLAIM_SLA_MILESTONE_CODES,
  type ClaimSlaMilestoneCode,
  type ClaimEvidenceContentType,
  type ClaimStatus,
  type ClaimQueueFilterStatus,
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
  @ApiPropertyOptional({
    enum: CLAIM_QUEUE_FILTER_STATUSES,
    description:
      'Without it the list shows the triage queue statuses only; pass RESOLUTION_IN_PROGRESS or READY_FOR_RETURN to see claims already past triage',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(CLAIM_QUEUE_FILTER_STATUSES)
  status?: ClaimQueueFilterStatus;

  @ApiPropertyOptional({ enum: PHYSICAL_CLAIM_TYPES })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(PHYSICAL_CLAIM_TYPES)
  type?: PhysicalClaimType;

  @ApiPropertyOptional({
    description:
      'true keeps only claims with an unmet, unpaused SLA milestone past its due time (set by the 15-minute SLA scan)',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsBoolean()
  slaOverdue?: boolean;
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

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-12-20',
    description:
      'Expected completion date (YYYY-MM-DD, Asia/Ho_Chi_Minh) from the target completion the Manager set. Null while no target is set and once the claim is READY_FOR_RETURN, CLOSED, REJECTED or CANCELLED. Not an SLA deadline.',
  })
  estimatedCompletionDate!: string | null;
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

  @ApiProperty({
    description:
      'An SLA milestone of the claim is overdue and not paused (flag from the 15-minute scan)',
  })
  slaOverdue!: boolean;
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

  @ApiProperty({
    description:
      'Plan uses taken in this cycle: closed plan claims plus approved plan claims still open (reserved)',
  })
  used!: number;

  @ApiProperty({ description: 'Plan uses allowed per cycle' })
  limit!: number;
}

class ClaimPlanEligibilityDto {
  @ApiProperty()
  planCode!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  endsAt?: string;

  @ApiPropertyOptional({
    type: ClaimPlanPeriodDto,
    description:
      'The plan cycle (from activation) that contains the claim submission. Absent when the plan is not active or the claim was submitted outside the plan period',
  })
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

  @ApiPropertyOptional({
    minimum: 1,
    description:
      'routeVersion shown by GET /admin/claims/{claimId}/work-order-options. 409 ROUTE_CHANGED:<current> when the route has changed since.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRouteVersion?: number;
}

class ClaimWorkOrderRouteSkillDto {
  @ApiProperty() skillCode!: string;
  @ApiProperty() minLevel!: number;
}

class ClaimWorkOrderRouteStepDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() sequenceNo!: number;
  @ApiProperty({ type: [ClaimWorkOrderRouteSkillDto] })
  requiredSkills!: ClaimWorkOrderRouteSkillDto[];
  @ApiPropertyOptional() depthMeasurementRequired?: boolean;
}

class ClaimWorkOrderRouteDto {
  @ApiProperty({ format: 'uuid' }) routeId!: string;
  @ApiProperty() routeCode!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Send as expectedRouteVersion when creating' })
  version!: number;
  @ApiProperty({ type: [ClaimWorkOrderRouteStepDto] })
  steps!: ClaimWorkOrderRouteStepDto[];
  @ApiProperty({ type: [String] }) eligibleJewelerIds!: string[];
}

export class ClaimWorkOrderOptionsDto {
  @ApiProperty({ type: [ClaimWorkOrderRouteDto] })
  routes!: ClaimWorkOrderRouteDto[];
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

class ClaimCurrentProposalDto {
  @ApiProperty({
    description: 'The decision still awaiting confirmation (legacy proposal)',
  })
  decision!: string;

  @ApiProperty({
    description: 'Send as expectedDecisionVersion when confirming',
  })
  decisionVersion!: number;

  @ApiProperty({
    description: 'Send as expectedEvidenceRevision when confirming',
  })
  evidenceRevision!: number;

  @ApiProperty({ format: 'uuid' })
  proposedBy!: string;

  @ApiProperty({ format: 'date-time' })
  proposedAt!: string;
}

class ClaimActiveDecisionDto {
  @ApiProperty({ format: 'uuid', description: 'Send as decisionEventId' })
  decisionEventId!: string;

  @ApiProperty({ description: 'Latest decision version on the claim' })
  decisionVersion!: number;

  @ApiProperty({ example: 'PAID_MAINTENANCE_APPROVED' })
  decisionCode!: string;

  @ApiPropertyOptional({ example: 'RESIZE' })
  serviceCode?: string;

  @ApiPropertyOptional({ description: 'Requested ring size, resize only' })
  requestedSize?: number;

  @ApiPropertyOptional({ description: 'Approved amount (VND) when set' })
  approvedAmount?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  decidedByUserId?: string;

  @ApiProperty({ format: 'date-time' })
  decidedAt!: string;
}

export class ClaimSlaMilestoneDto {
  @ApiProperty({ enum: CLAIM_SLA_MILESTONE_CODES })
  milestone!: ClaimSlaMilestoneCode;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'End of the N-th business day (Mon-Sat, Asia/Ho_Chi_Minh, minus configured holidays) plus any paused time. COMPLETION: target_completion_at plus paused time',
  })
  dueAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  metAt?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the scan first flagged the milestone overdue (a flag only; the claim is never closed)',
  })
  overdueAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  pausedAt?: string;

  @ApiPropertyOptional()
  pauseReason?: string;
}

export class ClaimSlaDto {
  @ApiProperty({ type: [ClaimSlaMilestoneDto] })
  milestones!: ClaimSlaMilestoneDto[];

  @ApiProperty({ description: 'An unmet, unpaused milestone is overdue' })
  overdue!: boolean;

  @ApiProperty({ description: 'An unmet milestone is paused' })
  paused!: boolean;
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

  @ApiPropertyOptional({
    type: ClaimCurrentProposalDto,
    description:
      'Present only for a legacy proposal recorded before one-manager decisions (08/12/2026); any manager may confirm it with CONFIRM_PROPOSAL',
  })
  currentProposal?: ClaimCurrentProposalDto;

  @ApiPropertyOptional({
    type: ClaimActiveDecisionDto,
    description:
      'The decision currently in effect (newest approved manager decision, not a proposal). Absent when the claim has none.',
  })
  activeDecision?: ClaimActiveDecisionDto;

  @ApiPropertyOptional({
    type: ClaimSlaDto,
    description:
      'SLA milestones (MF04 5.3). Rows appear once the 15-minute scan has seen the step; times are UTC ISO-8601',
  })
  sla?: ClaimSlaDto;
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

export class StaffClaimHandbackSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ enum: ['CREATED', 'VERIFIED', 'COMPLETED', 'EXPIRED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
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
