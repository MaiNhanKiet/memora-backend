import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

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
}

export class ProductionGemstoneDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiProperty()
  quantity!: number;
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
