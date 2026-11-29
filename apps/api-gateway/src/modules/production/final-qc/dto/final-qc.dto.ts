import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class FinalQcQueueQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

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

export class FinalQcResultDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiProperty()
  orderStatus!: string;
}
