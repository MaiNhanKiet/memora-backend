import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

class ClaimQcChecklistDto {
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

export class RecordClaimQcDto {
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

  @ApiProperty({ type: ClaimQcChecklistDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => ClaimQcChecklistDto)
  checklist!: ClaimQcChecklistDto;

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
    (body: RecordClaimQcDto, value: unknown) =>
      body.result === 'FAIL' || value !== undefined,
  )
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  evidenceIds?: string[];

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

export class ClaimQcResultDto {
  @ApiProperty({ format: 'uuid' })
  qcResultId!: string;

  @ApiProperty({ enum: ['PASS', 'FAIL'] })
  result!: string;

  @ApiProperty()
  orderStatus!: string;
}
