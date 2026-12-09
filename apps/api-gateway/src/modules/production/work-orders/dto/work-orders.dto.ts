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

  @ApiPropertyOptional()
  orderStatus?: string;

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
