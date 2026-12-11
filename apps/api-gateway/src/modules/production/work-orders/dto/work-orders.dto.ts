import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CLAIM_WORK_BLOCKERS,
  CORRECTIVE_SOURCE_TYPES,
  ORIGINAL_PACKAGE_SOURCES,
  JEWELER_WORK_STATES,
  JEWELER_WORK_END_REASONS,
  QC_CHECKLIST_CRITERIA,
  PRODUCTION_INCIDENT_TYPES,
  WORK_ORDER_STATUSES,
  type ProductionIncidentType,
  type WorkOrderStatus,
} from '@app/contracts';
import { ProductionRouteVersionDto } from '../../setup/dto/production-setup.dto';

export class CreateWorkOrderDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  routeId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  claimId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Idempotency key and Work Order id. Repeating it returns the same Work Order; REQUEST_ID_IN_USE (409) when it belongs to another Work Order.',
  })
  @IsOptional()
  @IsUUID('4')
  requestId?: string;

  @ApiPropertyOptional({
    minimum: 1,
    description:
      'routeVersion from the preview. 409 ROUTE_CHANGED:<current> when the route has a newer version.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRouteVersion?: number;

  @ApiPropertyOptional({
    example: '3f9a1c0b7d2e4a68',
    description:
      'planFingerprint from the preview. 409 PLAN_CHANGED:<fingerprint> when the lots or certified stones differ; nothing is allocated.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-f]{16}$/)
  expectedPlanFingerprint?: string;
}

export class PreviewWorkOrderDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  routeId!: string;
}

class PreviewMaterialLotDto {
  @ApiProperty({ format: 'uuid' }) stockLotId!: string;
  @ApiProperty() stockCode!: string;
  @ApiProperty({ example: 'RING_BLANK' }) kind!: string;
  @ApiProperty() quantity!: number;
}

class PreviewMaterialShortageDto {
  @ApiProperty({ enum: ['RING_BLANK', 'GEMSTONE'] }) kind!: string;
  @ApiProperty({ format: 'uuid' }) referenceId!: string;
  @ApiProperty() missing!: number;
}

class PreviewStepDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() sequenceNo!: number;
  @ApiPropertyOptional() depthMeasurementRequired?: boolean;
}

export class WorkOrderPreviewDto {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty({ format: 'uuid' }) ringItemId!: string;
  @ApiProperty({ format: 'uuid' }) ringItemVersionId!: string;
  @ApiProperty({ format: 'uuid' }) routeId!: string;
  @ApiProperty({
    description: 'Send as expectedRouteVersion when creating the Work Order',
  })
  routeVersion!: number;
  @ApiProperty({ format: 'uuid' }) lockId!: string;
  @ApiProperty({ format: 'uuid' }) finalConfirmationId!: string;
  @ApiProperty({ type: [PreviewStepDto] }) steps!: PreviewStepDto[];
  @ApiProperty({
    type: [PreviewMaterialLotDto],
    description:
      'Lots the system would take now, first received first. The system still chooses the lots when creating.',
  })
  lots!: PreviewMaterialLotDto[];
  @ApiProperty({ type: [String], format: 'uuid' })
  certifiedGemstoneIds!: string[];
  @ApiProperty({
    example: '3f9a1c0b7d2e4a68',
    description:
      'Hash of the lots and certified stones shown. Send as expectedPlanFingerprint when creating.',
  })
  planFingerprint!: string;
  @ApiProperty({
    type: [PreviewMaterialShortageDto],
    description: 'Not empty: creating would fail for insufficient material',
  })
  shortages!: PreviewMaterialShortageDto[];
  @ApiProperty({
    description: 'False while a certified stone has no authorized reservation',
  })
  certifiedReady!: boolean;
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The ring already has its Work Order; creating replays it',
  })
  existingWorkOrderId?: string;
}

export class AssignWorkOrderDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Current assignment ID or null when unassigned',
  })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsUUID()
  expectedAssignment!: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  jewelerUserId!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class AssignedWorkOrdersQueryDto {
  @ApiPropertyOptional({ enum: ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'] })
  @IsOptional()
  @IsIn(['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'])
  status?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class ManagedWorkOrdersQueryDto {
  @ApiPropertyOptional({ enum: WORK_ORDER_STATUSES })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(WORK_ORDER_STATUSES)
  status?: WorkOrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  jewelerId?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(['true', 'false'])
  hasOpenIncident?: 'true' | 'false';

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  ringItemId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  productionAttemptId?: string;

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

export class ReportProductionIncidentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  stepId!: string;

  @ApiProperty({ enum: PRODUCTION_INCIDENT_TYPES })
  @IsIn(PRODUCTION_INCIDENT_TYPES)
  exceptionType!: ProductionIncidentType;

  @ApiProperty({
    maxLength: 1000,
    description: 'Text description of the incident',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  evidence!: string;
}

export class ReportedProductionIncidentDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;

  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty({ enum: ['PENDING', 'RESOLVED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ProductionIncidentDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;

  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty({ enum: PRODUCTION_INCIDENT_TYPES })
  exceptionType!: string;

  @ApiProperty({ enum: ['PENDING', 'RESOLVED'] })
  status!: string;

  @ApiProperty()
  evidence!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Visible to managers' })
  reportedBy?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Visible to managers' })
  reviewedBy?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  resolvedAt?: string;

  @ApiPropertyOptional()
  resolution?: string;

  @ApiPropertyOptional({
    description:
      'True when the incident is RESOLVED and no other PENDING incident blocks the same step (the step may continue)',
  })
  canContinue?: boolean;
}

export class ManagedWorkOrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderNo!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ enum: WORK_ORDER_STATUSES })
  status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  jewelerId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  activeAssignmentId?: string;

  @ApiProperty()
  openIncidentCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class CompleteProductionStepDto {
  @ApiProperty({ enum: ['SUCCESS'] })
  @IsIn(['SUCCESS'])
  result!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ProductionLaserAuthorizationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Send it as authorizationId when recording the laser result',
  })
  authorizationId!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class ProductionStepLaserExecutionDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Equals the authorizationId it was recorded with; for a run that is not SUCCESS it is also the incident exceptionId',
  })
  executionId!: string;

  @ApiProperty({ enum: ['SUCCESS', 'FAILED', 'ABORTED'] })
  result!: string;

  @ApiProperty({ format: 'date-time' })
  executedAt!: string;

  @ApiPropertyOptional({ example: 0.15 })
  measuredDepthMm?: number;

  @ApiPropertyOptional()
  depthMeasurementMethod?: string;
}

export class ProductionStepLaserDto {
  @ApiPropertyOptional({
    type: ProductionLaserAuthorizationDto,
    description:
      "The signed-in jeweler's own unexpired laser authorization; absent when there is none, it expired, the step is completed, or it belongs to another jeweler",
  })
  activeAuthorization?: ProductionLaserAuthorizationDto;

  @ApiProperty({
    type: [ProductionStepLaserExecutionDto],
    description: 'Every recorded run of this step, oldest first',
  })
  executions!: ProductionStepLaserExecutionDto[];
}

export class ProductionStepDto {
  @ApiPropertyOptional()
  instructions?: string;

  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  sequence!: number;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional()
  blockedByIncident?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  activeIncidentId?: string;

  @ApiPropertyOptional({
    description:
      'Assigned (jeweler) detail only: true when a material step completion was started (its stock may already be consumed) but the step is not COMPLETED yet, for example after a lost response. Send POST .../steps/{stepId}/complete again with the same note (pendingCompletionNote); another note or another jeweler gets 409 STEP_COMPLETION_PENDING.',
  })
  completionPending?: boolean;

  @ApiPropertyOptional({
    description:
      'Note of the pending completion, to resend unchanged. Present only when the signed-in jeweler started it; absent when that completion had no note.',
  })
  pendingCompletionNote?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-09, assigned (jeweler) detail only, set whenever completionPending is true. true: the signed-in jeweler started this completion on an IN_PROGRESS Work Order and may resend POST .../steps/{stepId}/complete now, with pendingCompletionNote, or with no note when pendingCompletionNote is absent. false: the completion was started by another jeweler or no longer matches the planned materials; only read again. A hint: the write still checks assignment, state and gates.',
  })
  canResumePendingCompletion?: boolean;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the step was completed. Assigned (jeweler) detail only; absent while the step is open',
  })
  completedAt?: string;

  @ApiPropertyOptional({
    example: 'SUCCESS',
    description: 'Recorded step result. Assigned (jeweler) detail only',
  })
  result?: string;

  @ApiPropertyOptional({
    description:
      'Note sent with the step completion (laser step: the evidence). Assigned (jeweler) detail only',
  })
  note?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Present only when the signed-in jeweler completed the step; omitted when someone else did. Assigned (jeweler) detail only',
  })
  completedByUserId?: string;

  @ApiPropertyOptional({
    type: ProductionStepLaserDto,
    description: 'LASER_ENGRAVE step of the assigned (jeweler) detail only',
  })
  laser?: ProductionStepLaserDto;
}

export class ProductionGemstoneDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiProperty()
  quantity!: number;
}

export class ProductionEngravingPlacementDto {
  @ApiProperty({ format: 'uuid' })
  surfaceId!: string;

  @ApiProperty()
  surfaceType!: string;

  @ApiPropertyOptional()
  centerUMm?: number;

  @ApiPropertyOptional()
  centerAngleDeg?: number;

  @ApiProperty()
  centerVMm!: number;

  @ApiProperty()
  widthMm!: number;

  @ApiProperty()
  heightMm!: number;

  @ApiProperty()
  rotationDeg!: number;

  @ApiPropertyOptional({ description: 'SOUNDWAVE only' })
  segmentStartMs?: number;

  @ApiPropertyOptional({ description: 'SOUNDWAVE only' })
  segmentEndMs?: number;

  @ApiPropertyOptional({ description: 'SOUNDWAVE only' })
  waveStyle?: string;
}

export class ProductionEngravingDto {
  @ApiProperty({ enum: ['FINGERPRINT', 'SOUNDWAVE'] })
  sourceType!: string;

  @ApiProperty({ type: ProductionEngravingPlacementDto })
  placement!: ProductionEngravingPlacementDto;

  @ApiProperty({ description: 'sha256 the customer approved' })
  placementHash!: string;

  @ApiProperty()
  mappingVersion!: string;

  @ApiProperty({
    description:
      'Presigned GET of the locked SVG, valid 300 seconds. Never log or cache it.',
  })
  svgUrl!: string;
}

export class ProductionWorkProgressDto {
  @ApiProperty({ description: 'Steps with status COMPLETED', example: 2 })
  completed!: number;

  @ApiProperty({ description: 'All steps of the Work Order', example: 5 })
  total!: number;
}

/** J-BE-08: one stored QC photo, readable until expiresAt. */
export class ProductionQcEvidenceDto {
  @ApiProperty({ format: 'uuid' })
  evidenceId!: string;

  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  contentType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty({
    description:
      'Presigned GET URL (300 s). Read the Work Order again for a fresh one; never cached.',
  })
  url!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class ProductionQcRoundDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty({
    description:
      '1-based round among the QC results of the attempt. A REWORK reuses the attempt, so its round follows the earlier ones',
    example: 1,
  })
  round!: number;

  @ApiProperty({
    description:
      'True while this round has no QC result and the attempt is AWAITING_QC',
  })
  awaitingQc!: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  qcResultId?: string;

  @ApiPropertyOptional({ enum: ['PASS', 'FAIL'] })
  result?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  inspectedAt?: string;

  @ApiPropertyOptional({
    enum: ['REWORK', 'REMAKE', 'SCRAP'],
    description:
      "J-BE-01/02: the Manager's decision on a FAIL; absent while the FAIL waits for it",
  })
  disposition?: string;

  @ApiPropertyOptional({
    description: "J-BE-02 (assigned detail): the QC reviewer's notes",
  })
  notes?: string;

  @ApiPropertyOptional({
    enum: QC_CHECKLIST_CRITERIA,
    isArray: true,
    description:
      'J-BE-02 (assigned detail): Final QC checklist criteria that failed',
  })
  failedCriteria?: string[];

  @ApiPropertyOptional({
    type: () => ProductionQcEvidenceDto,
    isArray: true,
    description:
      'J-BE-08 (assigned detail): photos of this QC round, 300 s presigned URLs; absent when none or storage is unavailable',
  })
  evidence?: ProductionQcEvidenceDto[];
}

export class ProductionCorrectiveContextDto {
  @ApiProperty({ enum: ['REWORK', 'REMAKE'] })
  kind!: string;

  @ApiProperty({
    enum: CORRECTIVE_SOURCE_TYPES,
    description:
      'J-BE-10: QC = this Work Order answers a QC result (a FAIL, or the QC behind a post-SCRAP REMAKE). HANDOVER_INCIDENT = a REWORK the Manager decided on a handover recovery after a QC PASS (never a QC FAIL). UNKNOWN = the source could not be resolved; no source ids are returned.',
  })
  sourceType!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'sourceType QC only: the QC result this Work Order answers. J-BE-10: absent for HANDOVER_INCIDENT and UNKNOWN (it was always set before).',
  })
  sourceQcResultId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'sourceType HANDOVER_INCIDENT only: the production incident id',
  })
  sourceIncidentId?: string;

  @ApiPropertyOptional({
    description:
      'sourceType HANDOVER_INCIDENT only: what the Store reported about the damaged package',
  })
  sourceIncidentReason?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'sourceType HANDOVER_INCIDENT only: when the incident was recorded',
  })
  sourceIncidentOccurredAt?: string;

  @ApiPropertyOptional({
    enum: ['PASS', 'FAIL'],
    description: 'sourceType QC only',
  })
  sourceResult?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'sourceType QC only',
  })
  sourceInspectedAt?: string;

  @ApiPropertyOptional({
    description: "sourceType QC only: the QC reviewer's notes",
  })
  sourceNotes?: string;

  @ApiPropertyOptional({
    enum: QC_CHECKLIST_CRITERIA,
    isArray: true,
    description: 'sourceType QC only',
  })
  sourceFailedCriteria?: string[];

  @ApiPropertyOptional({
    description: "REWORK: the Manager's reason. REMAKE: the remake reason.",
  })
  reason?: string;

  @ApiPropertyOptional({ description: 'REWORK only: what to fix' })
  evidenceNote?: string;

  @ApiPropertyOptional({ description: 'REWORK only: the step to redo' })
  reworkStepName?: string;

  @ApiPropertyOptional({
    type: () => ProductionQcEvidenceDto,
    isArray: true,
    description:
      'J-BE-08, sourceType QC only: photos of the source QC round, 300 s presigned URLs; absent when none or storage is unavailable',
  })
  evidence?: ProductionQcEvidenceDto[];
}

export class ProductionOriginalPackageDto {
  @ApiProperty({ format: 'uuid' })
  packageId!: string;

  @ApiProperty({ example: 1 })
  packageVersion!: number;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ format: 'uuid' })
  lockId!: string;

  @ApiProperty({
    enum: ORIGINAL_PACKAGE_SOURCES,
    description:
      "LOCK: sales, REWORK and REMAKE Work Orders use the order's locked package. LATEST_COMPLETED_ATTEMPT: a claim Work Order uses the package of the ring's latest completed attempt",
  })
  source!: string;

  @ApiProperty({ enum: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'] })
  personalizationPackage!: string;

  @ApiPropertyOptional({
    type: ProductionEngravingDto,
    description:
      'Locked engraving with a 300 s presigned svgUrl; absent for NONE rings (valid)',
  })
  engraving?: ProductionEngravingDto;
}

export class ProductionClaimContextDto {
  @ApiProperty({ example: 'WARRANTY' })
  claimType!: string;

  @ApiPropertyOptional({ example: 'RESIZE' })
  serviceCode?: string;

  @ApiPropertyOptional({
    description: 'Approved requested size (ni VN) of a resize claim',
    example: 12,
  })
  targetSize?: number;

  @ApiPropertyOptional({
    description:
      "J-BE-05: the Manager's approved claim decision this work executes (e.g. WARRANTY_APPROVED, PAID_MAINTENANCE_APPROVED, REWORK_APPROVED). With serviceCode it is the approved scope; the customer's own request is not returned.",
    example: 'WARRANTY_APPROVED',
  })
  approvedDecisionCode?: string;

  @ApiPropertyOptional({
    description: "J-BE-05: the Manager's reason recorded with that decision",
  })
  approvedDecisionReason?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-05, resize only (targetSize set): the size (ni VN) the ring was made in, from its Production Package. The size measured at intake is not recorded (N/A).',
    example: 11,
  })
  originalSize?: number;

  @ApiPropertyOptional({
    description:
      'J-BE-05: size (ni VN) the after-sales QC of this Work Order measured before the work; absent until that QC recorded it',
  })
  measuredSizeBefore?: number;

  @ApiPropertyOptional({
    description:
      'J-BE-05: size (ni VN) the after-sales QC of this Work Order measured after the work; absent until that QC recorded it',
  })
  measuredSizeAfter?: number;

  @ApiProperty({
    description:
      'Holder type of the latest custody event (JEWELER, STORE, ...); NONE before any custody event',
    example: 'JEWELER',
  })
  custodyHolder!: string;

  @ApiProperty({ description: 'The ring is in the signed-in jeweler custody' })
  holderIsMe!: boolean;

  @ApiPropertyOptional({
    description:
      'Only while a paid service quote gates the work: whether the current approved quote is paid. Absent when Commerce did not answer. No amounts',
  })
  quotePaid?: boolean;

  @ApiProperty({
    enum: CLAIM_WORK_BLOCKERS,
    isArray: true,
    description:
      'Why start / complete are blocked by the claim; empty when they are not. CLAIM_NOT_IN_RESOLUTION, RING_NOT_HELD_BY_ME, SERVICE_QUOTE_UNPAID, SERVICE_QUOTE_STATUS_UNKNOWN (Commerce did not answer)',
  })
  blockers!: string[];
}

export class ProductionWorkOrderDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiPropertyOptional({ description: 'Work Order number' })
  workOrderNo?: string;

  @ApiPropertyOptional({
    enum: ['SALES', 'REWORK', 'REMAKE', 'CLAIM'],
    description:
      'SALES: original production; REWORK / REMAKE: correction after Final QC or handover; CLAIM: after-sales claim work',
  })
  workType?: string;

  @ApiPropertyOptional({
    description:
      'Approved claim service code (for example RE_ENGRAVING, RESIZE) when workType is CLAIM; absent when the claim decision has no service code',
  })
  claimServiceCode?: string;

  @ApiPropertyOptional({
    description:
      'Order number from Commerce. Assigned list and detail only; absent when Commerce does not answer',
  })
  orderNo?: string;

  @ApiPropertyOptional({
    description:
      'Ring template name of the locked ring version (Commerce catalog name). Assigned list and detail only; best effort',
  })
  templateName?: string;

  @ApiPropertyOptional({
    description:
      'Material name of the locked ring version (Commerce catalog name). Assigned list and detail only; best effort',
  })
  materialName?: string;

  @ApiPropertyOptional({
    enum: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'],
    description:
      'Personalization package as locked in the Production Package (not the live catalog)',
  })
  personalizationPackage?: string;

  @ApiPropertyOptional({
    description:
      "J-BE-03: public CDN URL of the template's primary catalog image. A reference picture of the template only (thumbnailKind CATALOG_REFERENCE), never the customer's final design; absent when Commerce did not answer or the template has no image.",
  })
  thumbnailUrl?: string;

  @ApiPropertyOptional({
    enum: ['CATALOG_REFERENCE'],
    description: 'J-BE-03: set with thumbnailUrl',
  })
  thumbnailKind?: string;

  @ApiPropertyOptional({
    type: ProductionStepDto,
    description:
      'First step (by sequence) that is not COMPLETED; absent when every step is done',
  })
  currentStep?: ProductionStepDto;

  @ApiPropertyOptional({ type: ProductionWorkProgressDto })
  progress?: ProductionWorkProgressDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      "The signed-in jeweler's current assignment. Each assignment gets a new id, so A -> B -> A returns a different id. Assigned list and detail only",
  })
  assignmentId?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the current assignment was made (ISO 8601). There is no separate deadline. Assigned list and detail only',
  })
  assignedAt?: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ format: 'uuid' })
  lockId!: string;

  @ApiProperty({ format: 'uuid' })
  packageId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiProperty({
    description:
      'Ring size to produce, in Vietnamese ring size (ni VN; same scale as the template variant standardSize and the customer targetSize; a size number, not millimetres). For a resize claim it is the approved requested size',
    example: 12,
  })
  targetSize!: number;

  @ApiPropertyOptional({ type: [ProductionGemstoneDto] })
  gemstones?: ProductionGemstoneDto[];

  @ApiProperty()
  status!: string;

  @ApiProperty()
  attemptStatus!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  startedAt?: string;

  @ApiPropertyOptional({
    description:
      'Commerce order status. Start response and assigned detail; in the detail it is UNKNOWN when Commerce does not answer',
  })
  orderStatus?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When the Work Order was completed. Assigned detail only',
  })
  completedAt?: string;

  @ApiPropertyOptional({
    type: ProductionQcRoundDto,
    description:
      'The QC round the Work Order completion submitted; present once it is COMPLETED. Assigned detail only',
  })
  qcRound?: ProductionQcRoundDto;

  @ApiPropertyOptional({
    type: ProductionOriginalPackageDto,
    description:
      'The Production Package the Work Order is built on. Assigned detail only; a Work Order without its package answers 409 ORIGINAL_PACKAGE_MISSING',
  })
  originalPackage?: ProductionOriginalPackageDto;

  @ApiPropertyOptional({
    type: ProductionClaimContextDto,
    description: 'Assigned detail of a CLAIM Work Order only',
  })
  claimContext?: ProductionClaimContextDto;

  @ApiProperty({ type: [ProductionStepDto] })
  steps!: ProductionStepDto[];

  @ApiPropertyOptional({ type: [ProductionIncidentDto] })
  incidents?: ProductionIncidentDto[];

  @ApiPropertyOptional({ description: 'Visible to managers' })
  packageVersion?: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Visible to managers' })
  routeId?: string;

  @ApiPropertyOptional({ description: 'Visible to managers' })
  routeVersion?: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Visible to managers' })
  jewelerId?: string;

  @ApiPropertyOptional({
    type: ProductionEngravingDto,
    description:
      'Locked engraving of a FINGERPRINT / SOUNDWAVE ring; absent for NONE rings',
  })
  engraving?: ProductionEngravingDto;

  @ApiPropertyOptional({ format: 'uuid' })
  claimId?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-01 (assigned list and detail): PENDING incidents of this Work Order (resolved ones are not counted)',
  })
  pendingIncidentCount?: number;

  @ApiPropertyOptional({
    enum: JEWELER_WORK_STATES,
    description:
      'J-BE-01 (assigned list and detail). TO_DO: not started. IN_PROGRESS. BLOCKED: a PENDING incident. AWAITING_QC: completed, no QC result for this Work Order yet (COMPLETED is not PASS). QC_FAILED_AWAITING_DECISION: FAIL without Manager decision. ENDED: see endReason; move it to history, do not count it as active.',
  })
  workState?: string;

  @ApiPropertyOptional({
    enum: JEWELER_WORK_END_REASONS,
    description:
      'J-BE-01, ENDED only. REWORK_ISSUED / REMAKE_ISSUED: a follow-up Work Order replaces this one.',
  })
  endReason?: string;

  @ApiPropertyOptional({
    type: ProductionCorrectiveContextDto,
    description:
      'J-BE-02 (assigned detail of a REWORK or REMAKE Work Order): the failed QC it answers and the Manager instruction. Never the earlier Work Order itself.',
  })
  correctiveContext?: ProductionCorrectiveContextDto;
}

export class WorkOrderMaterialLineDto {
  @ApiProperty({ format: 'uuid' })
  allocationId!: string;

  @ApiProperty({ enum: ['RING_BLANK', 'GEMSTONE', 'CERTIFIED_GEMSTONE'] })
  kind!: string;

  @ApiProperty({
    enum: ['PLANNED', 'ADDITIONAL'],
    description:
      'PLANNED: in a step plan of the attempt. ADDITIONAL: allocated to the attempt later (for example after a shortage was resolved)',
  })
  source!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Step whose completion consumes it (PLANNED only)',
  })
  stepId?: string;

  @ApiPropertyOptional()
  stepCode?: string;

  @ApiProperty()
  plannedQuantity!: number;

  @ApiProperty({
    description: 'Quantity while the allocation is ALLOCATED or CONSUMED',
  })
  allocatedQuantity!: number;

  @ApiProperty()
  consumedQuantity!: number;

  @ApiProperty({ description: 'max(planned - allocated, 0)' })
  missingQuantity!: number;

  @ApiPropertyOptional({
    enum: ['ALLOCATED', 'CONSUMED', 'RELEASED'],
    description: 'Absent when Commerce has no allocation for the attempt',
  })
  allocationStatus?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  gemstoneOptionId?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-04: blank "<template> - <material>", or the gemstone option name. Absent when Commerce has no allocation for the line.',
    example: 'Memora Signet Ring - Fingerprint Classic - White Gold 18K',
  })
  displayName?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-04: blank: material and standard size; gemstone: stone type, shape, size (mm) and colour/clarity grades when set',
    example: 'Diamond, Round, 3x3 mm, color F, clarity VS1',
  })
  specification?: string;

  @ApiPropertyOptional({
    enum: ['PIECE'],
    description:
      'J-BE-04: unit of every quantity of the line. Blanks and stones are counted in whole pieces; absent when Commerce has no allocation for the line.',
  })
  quantityUnit?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-04: business code of the allocated stock: the stock lot code, or the internal code of a certified stone',
  })
  stockCode?: string;

  @ApiPropertyOptional({
    description: 'J-BE-04, certified stone only: the certificate provider',
    example: 'GIA',
  })
  certificateProvider?: string;

  @ApiPropertyOptional({
    description: 'J-BE-04, certified stone only: the certificate number',
  })
  certificateNumber?: string;
}

export class WorkOrderMaterialsDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ type: [WorkOrderMaterialLineDto] })
  materials!: WorkOrderMaterialLineDto[];

  @ApiProperty({
    type: [ProductionIncidentDto],
    description:
      'MATERIAL_SHORTAGE incidents of the Work Order, open and resolved',
  })
  shortageReports!: ProductionIncidentDto[];
}

export class WorkOrderHistoryQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class WorkOrderHistoryItemDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderNo!: string;

  @ApiProperty({ enum: ['SALES', 'REWORK', 'REMAKE', 'CLAIM'] })
  workType!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  claimId?: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty()
  attemptNo!: number;

  @ApiProperty({ enum: ['ORIGINAL', 'REMAKE', 'AFTER_SALES'] })
  attemptType!: string;

  @ApiProperty({
    enum: ['ACTIVE', 'ENDED'],
    description:
      "The signed-in jeweler's latest assignment: ACTIVE (still holds it) or ENDED (reassigned)",
  })
  assignmentStatus!: string;

  @ApiProperty({ format: 'date-time' })
  assignedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  unassignedAt?: string;

  @ApiPropertyOptional({
    description:
      'Live Work Order status; only while assignmentStatus is ACTIVE',
  })
  status?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Only while assignmentStatus is ACTIVE',
  })
  completedAt?: string;

  @ApiProperty()
  stepsCompletedByMe!: number;

  @ApiPropertyOptional({
    description:
      'J-BE-06: Commerce order number; absent when Commerce did not answer',
  })
  orderNo?: string;

  @ApiPropertyOptional({
    description:
      "J-BE-06: catalog template name of the Work Order's ring version; absent when Commerce did not answer",
  })
  templateName?: string;

  @ApiPropertyOptional({ description: 'J-BE-06: catalog material name' })
  materialName?: string;

  @ApiPropertyOptional({
    enum: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'],
    description: "J-BE-06: from the Work Order's Production Package",
  })
  personalizationPackage?: string;

  @ApiPropertyOptional({
    description:
      "J-BE-03: public CDN URL of the template's primary catalog image. A reference picture of the template only (thumbnailKind CATALOG_REFERENCE), never the customer's final design; absent when Commerce did not answer or the template has no image.",
  })
  thumbnailUrl?: string;

  @ApiPropertyOptional({
    enum: ['CATALOG_REFERENCE'],
    description: 'J-BE-03: set with thumbnailUrl',
  })
  thumbnailKind?: string;

  @ApiPropertyOptional({
    description:
      'J-BE-06, CLAIM work only: the approved service code of the claim attempt',
  })
  claimServiceCode?: string;

  @ApiPropertyOptional({
    type: () => WorkOrderHistoryQcSummaryDto,
    description:
      'J-BE-06: the latest QC of this Work Order the jeweler may see (same round numbering as the history detail). Absent when it has not been inspected yet, or was inspected after the jeweler assignment ended.',
  })
  qcSummary?: WorkOrderHistoryQcSummaryDto;
}

export class WorkOrderHistoryQcSummaryDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({
    description: '1-based round among the QC results of the attempt',
  })
  round!: number;

  @ApiProperty({ example: 'FINAL' })
  qcType!: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiProperty({ format: 'date-time' })
  inspectedAt!: string;

  @ApiPropertyOptional({
    enum: ['REWORK', 'REMAKE', 'SCRAP'],
    description: "The Manager's decision on a FAIL; absent while it waits",
  })
  disposition?: string;
}

export class WorkOrderHistoryListDto {
  @ApiProperty({ type: [WorkOrderHistoryItemDto] })
  items!: WorkOrderHistoryItemDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}

export class WorkOrderHistoryAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  assignmentId!: string;

  @ApiProperty({ enum: ['ACTIVE', 'ENDED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  assignedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  unassignedAt?: string;
}

export class WorkOrderHistoryStepDto {
  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  sequence!: number;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiPropertyOptional()
  result?: string;

  @ApiPropertyOptional()
  note?: string;
}

export class WorkOrderHistoryQcRoundDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({
    description: '1-based round among the QC results of the attempt',
  })
  round!: number;

  @ApiProperty({ enum: ['FINAL', 'AFTER_SALES'] })
  qcType!: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiPropertyOptional({ example: 'REWORK' })
  disposition?: string;

  @ApiProperty({ format: 'date-time' })
  inspectedAt!: string;

  @ApiPropertyOptional({
    description: "J-BE-02 (assigned detail): the QC reviewer's notes",
  })
  notes?: string;

  @ApiPropertyOptional({
    enum: QC_CHECKLIST_CRITERIA,
    isArray: true,
    description:
      'J-BE-02 (assigned detail): Final QC checklist criteria that failed',
  })
  failedCriteria?: string[];

  @ApiPropertyOptional({
    type: () => ProductionQcEvidenceDto,
    isArray: true,
    description:
      'J-BE-08: photos of this round (rounds inside the jeweler history window only), 300 s presigned URLs; absent when none or storage is unavailable',
  })
  evidence?: ProductionQcEvidenceDto[];
}

export class WorkOrderHistoryLinkDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderNo!: string;

  @ApiProperty({ enum: ['SALES', 'REWORK', 'REMAKE', 'CLAIM'] })
  workType!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty()
  attemptNo!: number;

  @ApiProperty({
    enum: ['SOURCE', 'FOLLOW_UP'],
    description:
      'SOURCE: the Work Order this one corrects. FOLLOW_UP: a REWORK / REMAKE created from this one',
  })
  relation!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    description:
      'The signed-in jeweler has an assignment on it, so its history detail may be readable',
  })
  assignedToMe!: boolean;
}

export class WorkOrderHistoryDetailDto {
  @ApiProperty({ type: WorkOrderHistoryItemDto })
  workOrder!: WorkOrderHistoryItemDto;

  @ApiPropertyOptional({ format: 'uuid' })
  parentAttemptId?: string;

  @ApiProperty({
    type: [WorkOrderHistoryAssignmentDto],
    description: "The signed-in jeweler's own assignments only",
  })
  assignments!: WorkOrderHistoryAssignmentDto[];

  @ApiProperty({
    type: [WorkOrderHistoryStepDto],
    description:
      'Only steps the signed-in jeweler completed, before any reassignment away from them',
  })
  steps!: WorkOrderHistoryStepDto[];

  @ApiProperty({ type: [WorkOrderHistoryQcRoundDto] })
  qcRounds!: WorkOrderHistoryQcRoundDto[];

  @ApiProperty({ type: [WorkOrderHistoryLinkDto] })
  lineage!: WorkOrderHistoryLinkDto[];
}

export class AssignedWorkOrdersDto {
  @ApiProperty({ type: [ProductionWorkOrderDto] })
  items!: ProductionWorkOrderDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}

export class ProductionAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  assignmentId!: string;

  @ApiProperty({ format: 'date-time' })
  assignedAt!: string;

  @ApiProperty()
  status!: string;
}

export class ProductionStepResultDto {
  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiProperty()
  status!: string;
}

export class WorkOrderPlanningOptionsQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Work Order planning mode: sent together with ringItemId',
  })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Work Order planning mode: sent together with orderId',
  })
  @IsOptional()
  @IsUUID()
  ringItemId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Route versions mode: lists the ACTIVE route versions of this ring template. Cannot be combined with orderId or ringItemId',
  })
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ApiPropertyOptional({
    example: 'STANDARD_RING',
    pattern: '^[A-Z][A-Z0-9_]{0,59}$',
    description: 'Route versions mode only: narrows the list to one route code',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]{0,59}$/)
  routeCode?: string;
}

export class AuthorizeLaserExecutionDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() stepId!: string;
}

export class RecordLaserExecutionDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() authorizationId!: string;
  @ApiProperty({ enum: ['SUCCESS', 'FAILED', 'ABORTED'] })
  @IsIn(['SUCCESS', 'FAILED', 'ABORTED'])
  result!: string;
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  machineCode?: string;
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  evidence?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  measuredDepthMm?: number;
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  depthMeasurementMethod?: string;
}

class PlannedRouteSkillDto {
  @ApiProperty() skillCode!: string;
  @ApiProperty() minLevel!: number;
}

class PlannedRouteStepDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() sequenceNo!: number;
  @ApiProperty({ type: [PlannedRouteSkillDto] })
  requiredSkills!: PlannedRouteSkillDto[];
  @ApiPropertyOptional() depthMeasurementRequired?: boolean;
}
class WorkOrderPlanningRouteDto {
  @ApiProperty() routeId!: string;
  @ApiProperty() routeCode!: string;
  @ApiProperty() name!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [PlannedRouteStepDto] }) steps!: PlannedRouteStepDto[];
  @ApiProperty({ type: [String] }) eligibleJewelerIds!: string[];
}
export class WorkOrderPlanningOptionsResponseDto {
  @ApiProperty({ type: [WorkOrderPlanningRouteDto] })
  routes!: WorkOrderPlanningRouteDto[];
}
export class ActiveProductionRoutesResponseDto {
  @ApiProperty({ type: () => [ProductionRouteVersionDto] })
  routes!: ProductionRouteVersionDto[];
}
export class LaserAuthorizationResponseDto {
  @ApiProperty() authorizationId!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty() packageId!: string;
  @ApiProperty() profileId!: string;
  @ApiProperty() machineCode!: string;
  @ApiProperty() svgUrl!: string;
  @ApiProperty() depthMeasurementRequired!: boolean;
}
export class LaserExecutionResponseDto {
  @ApiProperty() executionId!: string;
  @ApiProperty() stepId!: string;
  @ApiProperty() result!: string;
  @ApiPropertyOptional() exceptionId?: string;
}
