import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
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
import {
  FINAL_QC_QUEUE_STATUSES,
  type FinalQcDisposition,
  type FinalQcQueueStatus,
} from '@app/contracts';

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
  @MaxLength(1000)
  notes?: string;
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
    description: 'Condition observed during SCRAP',
  })
  @ValidateIf(
    (body: ApplyFinalQcDispositionDto, value: unknown) =>
      body.disposition === 'SCRAP' || value !== undefined,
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
