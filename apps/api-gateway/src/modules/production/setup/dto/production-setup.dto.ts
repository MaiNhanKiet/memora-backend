import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  LASER_PERSONALIZATION_TYPES,
  LASER_PROFILE_STATUSES,
  type LaserPersonalizationType,
  type LaserProfileStatus,
} from '@app/contracts';

export const LASER_PROFILE_CODE_REGEX = /^[A-Z][A-Z0-9_]{0,79}$/;
export const ROUTE_CODE_REGEX = /^[A-Z][A-Z0-9_]{0,59}$/;
export const MACHINE_CODE_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/* ---------------------------------------------------------------- queries */

export class PaginationQueryDto {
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

export class LaserProfilesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'FP_GOLD_18K' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  code?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional({ example: 'LASER-01' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  machineCode?: string;

  @ApiPropertyOptional({ enum: LASER_PERSONALIZATION_TYPES })
  @IsOptional()
  @IsIn(LASER_PERSONALIZATION_TYPES)
  personalizationType?: LaserPersonalizationType;

  @ApiPropertyOptional({ enum: LASER_PROFILE_STATUSES })
  @IsOptional()
  @IsIn(LASER_PROFILE_STATUSES)
  status?: LaserProfileStatus;
}

export class JewelerSkillsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  jewelerId?: string;

  @ApiPropertyOptional({ example: 'LASER_ENGRAVING' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  skillCode?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Only skills that are active, verified and not expired',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  effectiveOnly?: boolean;
}

/* ----------------------------------------------------------------- bodies */

export class CreateLaserProfileDto {
  @ApiProperty({ example: 'FP_GOLD_18K', pattern: '^[A-Z][A-Z0-9_]{0,79}$' })
  @IsString()
  @Matches(LASER_PROFILE_CODE_REGEX)
  code!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  materialId!: string;

  @ApiProperty({ example: 'LASER-01', pattern: '^[a-zA-Z0-9_-]{1,80}$' })
  @IsString()
  @Matches(MACHINE_CODE_REGEX)
  machineCode!: string;

  @ApiProperty({ enum: LASER_PERSONALIZATION_TYPES })
  @IsIn(LASER_PERSONALIZATION_TYPES)
  personalizationType!: LaserPersonalizationType;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  powerPct?: number;

  @ApiPropertyOptional({ exclusiveMinimum: true, minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(Number.MIN_VALUE)
  speedMmS?: number;

  @ApiPropertyOptional({ exclusiveMinimum: true, minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(Number.MIN_VALUE)
  frequencyKhz?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  passes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  focusOffsetMm?: number;

  @ApiProperty({ exclusiveMinimum: true, minimum: 0, example: 0.15 })
  @IsNumber()
  @Min(Number.MIN_VALUE)
  expectedDepthMm!: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  depthToleranceMm?: number;
}

export class ApproveLaserProfileDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'updatedAt the Manager reviewed. 409 LASER_PROFILE_CHANGED when it differs.',
  })
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;
}

export class RouteStepSkillDto {
  @ApiProperty({ example: 'LASER_ENGRAVING' })
  @IsString()
  @Matches(ROUTE_CODE_REGEX)
  skillCode!: string;

  @ApiProperty({ minimum: 1, maximum: 3 })
  @IsInt()
  @Min(1)
  @Max(3)
  minLevel!: number;
}

export class RouteStepLaserBindingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  templateVariantId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  materialId!: string;

  @ApiProperty({ enum: LASER_PERSONALIZATION_TYPES })
  @IsIn(LASER_PERSONALIZATION_TYPES)
  personalizationType!: LaserPersonalizationType;

  @ApiProperty({ example: 'LASER-01' })
  @IsString()
  @Matches(MACHINE_CODE_REGEX)
  machineCode!: string;

  @ApiProperty({ format: 'uuid', description: 'An ACTIVE laser profile id' })
  @IsUUID()
  laserProcessProfileId!: string;

  @ApiProperty()
  @IsBoolean()
  depthMeasurementRequired!: boolean;

  @ApiProperty({ exclusiveMinimum: true, minimum: 0 })
  @IsNumber()
  @Min(Number.MIN_VALUE)
  maximumSafeDepthMm!: number;
}

export class RouteStepDto {
  @ApiProperty({ example: 'LASER_ENGRAVE', pattern: '^[A-Z][A-Z0-9_]{0,59}$' })
  @IsString()
  @Matches(ROUTE_CODE_REGEX)
  code!: string;

  @ApiProperty({ minLength: 1, maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ minimum: 1, maximum: 32767 })
  @IsInt()
  @Min(1)
  @Max(32767)
  sequenceNo!: number;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instructions?: string;

  @ApiPropertyOptional({ type: [RouteStepSkillDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RouteStepSkillDto)
  requiredSkills?: RouteStepSkillDto[];

  @ApiPropertyOptional({
    type: [RouteStepLaserBindingDto],
    description: 'Required (and only allowed) on the LASER_ENGRAVE step',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RouteStepLaserBindingDto)
  laserProfiles?: RouteStepLaserBindingDto[];
}

export class CreateProductionRouteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringTemplateId!: string;

  @ApiProperty({ example: 'STANDARD_RING', pattern: '^[A-Z][A-Z0-9_]{0,59}$' })
  @IsString()
  @Matches(ROUTE_CODE_REGEX)
  routeCode!: string;

  @ApiProperty({ minLength: 1, maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ type: [RouteStepDto], minItems: 1, maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RouteStepDto)
  steps!: RouteStepDto[];

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'routeId of the ACTIVE route version of this routeCode the Manager reviewed (from GET /admin/production/routes?templateId=). Null or omitted means no ACTIVE version of this code was expected. 409 PRODUCTION_ROUTE_CHANGED when the current ACTIVE version differs.',
  })
  @IsOptional()
  @IsUUID()
  expectedActiveRouteId?: string | null;
}

export class UpsertJewelerSkillDto {
  @ApiProperty({
    example: 'LASER_ENGRAVING',
    pattern: '^[A-Z][A-Z0-9_]{0,59}$',
  })
  @IsString()
  @Matches(ROUTE_CODE_REGEX)
  skillCode!: string;

  @ApiProperty({ minimum: 1, maximum: 3 })
  @IsInt()
  @Min(1)
  @Max(3)
  level!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Must be in the future. PUT replaces the row: absent = null.',
  })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'updatedAt of the row being replaced. When sent, the update is conditional on it (409 JEWELER_SKILL_CHANGED when the row changed or is gone). When omitted, the call only creates: 409 JEWELER_SKILL_CHANGED if the skill already exists.',
  })
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;
}

/* -------------------------------------------------------------- responses */

export class ProductionPackageWorkOrderDto {
  @ApiProperty({ format: 'uuid' }) workOrderId!: string;
  @ApiProperty() workOrderNo!: string;
  @ApiProperty() status!: string;
}

export class ProductionPackageDto {
  @ApiProperty({ format: 'uuid' }) packageId!: string;
  @ApiProperty() packageNo!: string;
  @ApiProperty({ format: 'uuid' }) ringItemId!: string;
  @ApiProperty({ format: 'uuid' }) designLockId!: string;
  @ApiProperty({ format: 'uuid' }) ringItemVersionId!: string;
  @ApiProperty({ format: 'uuid' }) templateVariantId!: string;
  @ApiPropertyOptional({ format: 'uuid' }) laserProcessProfileId?: string;
  @ApiPropertyOptional() effectiveWallThicknessMm?: number;
  @ApiPropertyOptional() maxSafeEngravingDepthMm?: number;
  @ApiPropertyOptional() expectedEngravingDepthMm?: number;
  @ApiPropertyOptional() depthToleranceMm?: number;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true })
  laserProcessSnapshot!: Record<string, unknown> | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true })
  placementSnapshot!: Record<string, unknown> | null;
  @ApiProperty() packageVersion!: number;
  @ApiProperty() status!: string;
  @ApiProperty() hasLaserSvg!: boolean;
  @ApiProperty() hasLaserDxf!: boolean;
  @ApiPropertyOptional() mappingVersion?: string;
  @ApiProperty() fileChecksum!: string;
  @ApiPropertyOptional({ format: 'uuid' }) generatedByUserId?: string;
  @ApiProperty({ format: 'date-time' }) generatedAt!: string;
  @ApiPropertyOptional({ format: 'uuid' }) supersedesPackageId?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: [ProductionPackageWorkOrderDto] })
  workOrders!: ProductionPackageWorkOrderDto[];
}

export class LaserProfileDto {
  @ApiProperty({ format: 'uuid' }) profileId!: string;
  @ApiProperty() code!: string;
  @ApiProperty({ format: 'uuid' }) materialId!: string;
  @ApiProperty() machineCode!: string;
  @ApiProperty({ enum: LASER_PERSONALIZATION_TYPES })
  personalizationType!: string;
  @ApiPropertyOptional() powerPct?: number;
  @ApiPropertyOptional() speedMmS?: number;
  @ApiPropertyOptional() frequencyKhz?: number;
  @ApiProperty() passes!: number;
  @ApiPropertyOptional() focusOffsetMm?: number;
  @ApiProperty() expectedDepthMm!: number;
  @ApiPropertyOptional() depthToleranceMm?: number;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ enum: LASER_PROFILE_STATUSES }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) effectiveFrom?: string;
  @ApiPropertyOptional({ format: 'date-time' }) effectiveTo?: string;
  @ApiPropertyOptional({ format: 'uuid' }) createdByUserId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) approvedByUserId?: string;
  @ApiPropertyOptional({ format: 'date-time' }) approvedAt?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class ProductionRouteVersionDto {
  @ApiProperty({ format: 'uuid' }) routeId!: string;
  @ApiProperty({ format: 'uuid' }) ringTemplateId!: string;
  @ApiProperty() routeCode!: string;
  @ApiProperty() name!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ example: 'ACTIVE' }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) effectiveFrom?: string;
  @ApiPropertyOptional({ format: 'date-time' }) effectiveTo?: string;
  @ApiPropertyOptional({ format: 'uuid' }) createdByUserId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) approvedByUserId?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: [RouteStepDto] }) steps!: RouteStepDto[];
  @ApiProperty({
    type: [String],
    description:
      'Previous ACTIVE versions of the same route code, now INACTIVE',
  })
  deactivatedRouteIds!: string[];
}

class DashboardStatusCountDto {
  @ApiProperty() status!: string;
  @ApiProperty() count!: number;
}

class DashboardJewelerLoadDto {
  @ApiProperty({ format: 'uuid' }) jewelerId!: string;
  @ApiProperty() assigned!: number;
  @ApiProperty() inProgress!: number;
}

export class ProductionDashboardDto {
  @ApiProperty({ type: [DashboardStatusCountDto] })
  workOrdersByStatus!: DashboardStatusCountDto[];
  @ApiProperty({ description: 'Vietnam calendar day (UTC+7)' })
  completedToday!: number;
  @ApiProperty() completedLast7Days!: number;
  @ApiProperty() awaitingQc!: number;
  @ApiProperty({ description: 'Awaiting QC after an earlier failed QC' })
  awaitingQcRecheck!: number;
  @ApiProperty() openExceptionsPending!: number;
  @ApiProperty() openExceptionsApproved!: number;
  @ApiProperty({ type: [DashboardJewelerLoadDto] })
  jewelerLoad!: DashboardJewelerLoadDto[];
  @ApiProperty({ format: 'date-time' }) generatedAt!: string;
}

export class JewelerSkillDto {
  @ApiProperty({ format: 'uuid' }) skillId!: string;
  @ApiProperty({ format: 'uuid' }) jewelerId!: string;
  @ApiProperty() skillCode!: string;
  @ApiProperty({ minimum: 1, maximum: 3 }) level!: number;
  @ApiProperty() active!: boolean;
  @ApiPropertyOptional({ format: 'uuid' }) verifiedByUserId?: string;
  @ApiPropertyOptional({ format: 'date-time' }) verifiedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
  @ApiPropertyOptional() notes?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ description: 'Active, verified and not expired' })
  effective!: boolean;
}
