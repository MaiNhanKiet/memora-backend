import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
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
}

export class AssignWorkOrderDto {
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

export class ProductionWorkOrderDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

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

  @ApiProperty()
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
