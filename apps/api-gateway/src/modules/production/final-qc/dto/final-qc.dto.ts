import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsNumber } from 'class-validator';
import {
  CERTIFIED_STONE_RECOVERY_ACTIONS,
  FINAL_QC_QUEUE_STATUSES,
  type CertifiedStoneDecision,
  type FinalQcDisposition,
  type FinalQcQueueStatus,
} from '@app/contracts';
import { ProductionEngravingDto } from '../../work-orders/dto/work-orders.dto';

export class FinalQcQueueQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({
    enum: FINAL_QC_QUEUE_STATUSES,
    default: 'AWAITING_QC',
  })
  @IsOptional()
  @IsIn(FINAL_QC_QUEUE_STATUSES)
  status?: FinalQcQueueStatus;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class FinalQcChecklistDto {
  @ApiProperty({
    description: 'Whether this criterion is acceptable when applicable',
  })
  @IsBoolean()
  design!: boolean;

  @ApiProperty({
    description: 'Whether this criterion is acceptable when applicable',
  })
  @IsBoolean()
  gemstone!: boolean;

  @ApiProperty({
    description: 'Whether this criterion is acceptable when applicable',
  })
  @IsBoolean()
  size!: boolean;

  @ApiProperty({
    description: 'Whether this criterion is acceptable when applicable',
  })
  @IsBoolean()
  finishing!: boolean;

  @ApiProperty({
    description: 'Whether this criterion is acceptable when applicable',
  })
  @IsBoolean()
  safety!: boolean;

  @ApiPropertyOptional({
    description:
      'Engraving matches the locked artwork (FINGERPRINT: approved transform; SOUNDWAVE: chosen segment and fixed template geometry). Required for a FINGERPRINT or SOUNDWAVE ring and for claim QC whose work re-engraved the ring (REMAKE or RE_ENGRAVING of a FINGERPRINT / SOUNDWAVE ring) (400 FINAL_QC_ENGRAVING_REQUIRED when missing); must be omitted for a NONE ring and for claim work without re-engraving (400 FINAL_QC_ENGRAVING_NOT_APPLICABLE). PASS needs it true; FAIL may carry engraving=false. In sales QC a FAIL with engraving=false can only be fixed by REMAKE.',
  })
  @IsOptional()
  @IsBoolean()
  engraving?: boolean;
}

export class RecordFinalQcDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Work order from the QC queue. Required for a rework round.',
  })
  @IsOptional()
  @IsUUID()
  workOrderId?: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  @IsIn(['PASS', 'FAIL'])
  result!: string;

  @ApiProperty({ type: FinalQcChecklistDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => FinalQcChecklistDto)
  checklist!: FinalQcChecklistDto;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'One to five uploaded photo IDs for FAIL',
  })
  @ValidateIf(
    (body: RecordFinalQcDto, value: unknown) =>
      body.result === 'FAIL' || value !== undefined,
  )
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  evidenceIds?: string[];
}

class FinalQcReworkStepDto {
  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class FinalQcScrapMaterialDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  allocationId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity!: number;
}

class FinalQcScrapEligibleMaterialDto extends FinalQcScrapMaterialDto {
  @ApiProperty()
  kind!: string;

  @ApiProperty()
  stepCode!: string;
}

class FinalQcScrapWriteOffDto extends FinalQcScrapMaterialDto {
  @ApiProperty({ format: 'uuid' })
  movementId!: string;
}

class FinalQcScrapDecisionDto {
  @ApiProperty()
  reason!: string;

  @ApiProperty()
  evidenceNote!: string;

  @ApiProperty({ type: [FinalQcScrapMaterialDto] })
  materials!: FinalQcScrapMaterialDto[];

  @ApiProperty({ format: 'date-time' })
  decidedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;

  @ApiPropertyOptional({ type: [FinalQcScrapWriteOffDto] })
  writeOffs?: FinalQcScrapWriteOffDto[];
}

class ScrappedCertifiedStoneDto {
  @ApiProperty({ format: 'uuid' })
  sourceAllocationId!: string;

  @ApiProperty()
  writtenOff!: boolean;
}

class CertifiedStoneDecisionDto implements CertifiedStoneDecision {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceAllocationId!: string;

  @ApiProperty({ enum: CERTIFIED_STONE_RECOVERY_ACTIONS })
  @IsIn(CERTIFIED_STONE_RECOVERY_ACTIONS)
  action!: CertifiedStoneDecision['action'];

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  inspectionNote!: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @Matches(/\S/)
  @MaxLength(150)
  certificateNumber!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required for REPLACE_EQUIVALENT',
  })
  @ValidateIf(
    (body: CertifiedStoneDecisionDto, value: unknown) =>
      body.action === 'REPLACE_EQUIVALENT' || value !== undefined,
  )
  @IsUUID()
  replacementGemstoneId?: string;
}

export class FinalQcLaserExecutionDto {
  @ApiProperty({ format: 'uuid' })
  executionId!: string;

  @ApiProperty({ enum: ['SUCCESS'] })
  result!: string;

  @ApiProperty({ format: 'date-time' })
  executedAt!: string;

  @ApiPropertyOptional({ description: 'Measured engraving depth (mm)' })
  measuredDepthMm?: number;

  @ApiPropertyOptional()
  depthMeasurementMethod?: string;

  @ApiPropertyOptional({
    description: 'Expected depth (mm) locked in the Production Package',
  })
  expectedDepthMm?: number;

  @ApiPropertyOptional({
    description: 'Allowed deviation (mm) locked in the Production Package',
  })
  depthToleranceMm?: number;

  @ApiPropertyOptional()
  machineCode?: string;
}

export class FinalQcQueueItemDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiPropertyOptional({ enum: FINAL_QC_QUEUE_STATUSES })
  status?: FinalQcQueueStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  qcResultId?: string;

  @ApiPropertyOptional({ type: [FinalQcReworkStepDto] })
  eligibleSteps?: FinalQcReworkStepDto[];

  @ApiPropertyOptional({
    enum: ['PLANNED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
  })
  workOrderStatus?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'New REMAKE attempt' })
  newAttemptId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Work Order on the REMAKE attempt, when planned',
  })
  newWorkOrderId?: string;

  @ApiPropertyOptional({
    description: 'Recorded reason to use when retrying REMAKE',
  })
  remakeReason?: string;

  @ApiPropertyOptional({ type: [FinalQcScrapEligibleMaterialDto] })
  scrapEligibleMaterials?: FinalQcScrapEligibleMaterialDto[];

  @ApiPropertyOptional({ type: FinalQcScrapDecisionDto })
  scrapDecision?: FinalQcScrapDecisionDto;

  @ApiPropertyOptional({ format: 'uuid' })
  scrapExceptionId?: string;

  @ApiPropertyOptional({
    enum: ['AVAILABLE', 'PENDING', 'PLANNED', 'REQUIRES_MATERIAL_DECISION'],
  })
  remakeStatus?: string;

  @ApiPropertyOptional({ type: [ScrappedCertifiedStoneDto] })
  certifiedStones?: ScrappedCertifiedStoneDto[];

  @ApiPropertyOptional({ type: [CertifiedStoneDecisionDto] })
  certifiedStoneDecisions?: CertifiedStoneDecisionDto[];

  @ApiPropertyOptional({
    type: ProductionEngravingDto,
    description:
      'FINGERPRINT / SOUNDWAVE rings only (AWAITING_QC, AWAITING_DISPOSITION, REWORK_IN_PROGRESS): the locked artwork to check the engraving against. When present, checklist.engraving is required.',
  })
  engraving?: ProductionEngravingDto;

  @ApiPropertyOptional({
    type: FinalQcLaserExecutionDto,
    description:
      'FINGERPRINT / SOUNDWAVE rings only, once the laser step of the current attempt succeeded',
  })
  laserExecution?: FinalQcLaserExecutionDto;
}

export class ResolveProductionExceptionDto {
  @ApiProperty({ enum: ['REMAKE', 'RESUME', 'PROCEED', 'REWORK'] })
  @IsIn(['REMAKE', 'RESUME', 'PROCEED', 'REWORK'])
  decision!: 'REMAKE' | 'RESUME' | 'PROCEED' | 'REWORK';
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  requestId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  stepId?: string;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({
    type: [CertifiedStoneDecisionDto],
    description: 'Only for REMAKE',
  })
  @ValidateIf(
    (_body: ResolveProductionExceptionDto, value: unknown) =>
      value !== undefined,
  )
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CertifiedStoneDecisionDto)
  certifiedStoneDecisions?: CertifiedStoneDecisionDto[];
}

export class ResolveProductionExceptionResultDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;

  @ApiProperty({ enum: ['REMAKE'] })
  decision!: 'REMAKE';

  @ApiProperty({ format: 'uuid' })
  sourceAttemptId!: string;

  @ApiProperty({ format: 'uuid' })
  newAttemptId!: string;

  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderStatus!: string;
}

export class HandoverProductionExceptionResultDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;
  @ApiProperty({ enum: ['PROCEED', 'REWORK'] })
  decision!: 'PROCEED' | 'REWORK';
  @ApiProperty({ format: 'uuid' })
  recoveryId!: string;
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;
  @ApiProperty({ format: 'uuid' })
  sourceAttemptId!: string;
  @ApiPropertyOptional({ format: 'uuid' })
  workOrderId?: string;
  @ApiPropertyOptional()
  workOrderStatus?: string;
}

export class ResumeProductionExceptionResultDto {
  @ApiProperty({ format: 'uuid' })
  exceptionId!: string;

  @ApiProperty({ enum: ['RESUME'] })
  decision!: 'RESUME';

  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty({ format: 'uuid' })
  stepId!: string;

  @ApiProperty({ enum: ['RESOLVED'] })
  status!: 'RESOLVED';

  @ApiProperty({ format: 'date-time' })
  resolvedAt!: string;
}

export class FinalQcQueueDto {
  @ApiProperty({ type: [FinalQcQueueItemDto] })
  items!: FinalQcQueueItemDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}

export class ApplyFinalQcDispositionDto {
  @ApiProperty({ enum: ['REWORK', 'REMAKE', 'SCRAP'] })
  @IsIn(['REWORK', 'REMAKE', 'SCRAP'])
  disposition!: FinalQcDisposition;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required for REWORK.',
  })
  @ValidateIf(
    (body: ApplyFinalQcDispositionDto, value: unknown) =>
      body.disposition === 'REWORK' || value !== undefined,
  )
  @IsUUID()
  stepId?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Evidence for REWORK or condition observed during SCRAP',
  })
  @ValidateIf(
    (body: ApplyFinalQcDispositionDto, value: unknown) =>
      ['SCRAP', 'REWORK'].includes(body.disposition) || value !== undefined,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  evidenceNote?: string;

  @ApiPropertyOptional({
    type: [FinalQcScrapMaterialDto],
    description: 'Consumed quantities to write off for SCRAP',
  })
  @ValidateIf(
    (body: ApplyFinalQcDispositionDto, value: unknown) =>
      body.disposition === 'SCRAP' || value !== undefined,
  )
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((item: FinalQcScrapMaterialDto | null) =>
    typeof item?.allocationId === 'string'
      ? item.allocationId.toLowerCase()
      : item,
  )
  @ValidateNested({ each: true })
  @Type(() => FinalQcScrapMaterialDto)
  materials?: FinalQcScrapMaterialDto[];

  @ApiProperty({ maxLength: 1000 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason!: string;
}

export class FinalQcDispositionResultDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ enum: ['REWORK', 'REMAKE', 'SCRAP'] })
  disposition!: FinalQcDisposition;

  @ApiProperty({
    format: 'uuid',
    description: 'Production attempt of the source Final QC',
  })
  attemptId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Present for REMAKE' })
  newAttemptId?: string;

  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty()
  workOrderStatus!: string;

  @ApiPropertyOptional({ enum: ['SCRAPPED'] })
  attemptStatus?: 'SCRAPPED';

  @ApiPropertyOptional({ type: [FinalQcScrapWriteOffDto] })
  writeOffs?: FinalQcScrapWriteOffDto[];
}

export class FinalQcResultDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiProperty()
  orderStatus!: string;
}

class FinalQcEvidenceFileDto {
  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: string;

  @ApiProperty({ minimum: 1, maximum: 10000000 })
  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

export class FinalQcEvidenceUploadsDto {
  @ApiProperty({ type: [FinalQcEvidenceFileDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => FinalQcEvidenceFileDto)
  files!: FinalQcEvidenceFileDto[];
}

class QcEvidenceUploadDto {
  @ApiProperty() evidenceId!: string;
  @ApiProperty() uploadUrl!: string;
  @ApiProperty({ type: Object }) uploadHeaders!: Record<string, string>;
  @ApiProperty() expiresAt!: string;
}

export class QcEvidenceUploadsResponseDto {
  @ApiProperty({ type: [QcEvidenceUploadDto] }) uploads!: QcEvidenceUploadDto[];
}

class QcEvidenceViewDto {
  @ApiProperty() evidenceId!: string;
  @ApiProperty() contentType!: string;
  @ApiProperty() sizeBytes!: number;
  @ApiProperty() url!: string;
}

class AttemptFinalQcResultDto {
  @ApiProperty() qcResultId!: string;
  @ApiProperty() workOrderId!: string;
  @ApiProperty() result!: string;
  @ApiProperty({ type: FinalQcChecklistDto }) checklist!: FinalQcChecklistDto;
  @ApiPropertyOptional() notes?: string;
  @ApiProperty() inspectedAt!: string;
  @ApiPropertyOptional() disposition?: string;
  @ApiProperty({ type: [QcEvidenceViewDto] }) evidence!: QcEvidenceViewDto[];
  @ApiPropertyOptional() reworkEvidenceNote?: string;
}

export class AttemptFinalQcHistoryDto {
  @ApiProperty({ type: [AttemptFinalQcResultDto] })
  results!: AttemptFinalQcResultDto[];

  @ApiPropertyOptional({
    type: ProductionEngravingDto,
    description:
      'FINGERPRINT / SOUNDWAVE rings only: the locked artwork of this attempt',
  })
  engraving?: ProductionEngravingDto;

  @ApiPropertyOptional({ type: FinalQcLaserExecutionDto })
  laserExecution?: FinalQcLaserExecutionDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Set when the attempt is claim work: results are the after-sales QC of this claim and the engraving is its own Work Order (only when the claim work re-engraves). Absent for an original-order attempt.',
  })
  claimId?: string;
}

export class RecordClaimQcDto extends RecordFinalQcDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attemptId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  measuredSizeBefore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  measuredSizeAfter?: number;
}
