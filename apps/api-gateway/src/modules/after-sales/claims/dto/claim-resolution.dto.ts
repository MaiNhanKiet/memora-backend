import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CLAIM_RESOLUTION_DECISIONS,
  CERTIFIED_STONE_RECOVERY_ACTIONS,
  type ClaimCertifiedStoneDecision,
  type ClaimResolutionDecision,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

class ClaimCommandDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;
}

class ClaimDecisionCommandDto extends ClaimCommandDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  expectedDecisionVersion!: number;
}

class ClaimCertifiedStoneDecisionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceAllocationId!: string;

  @ApiProperty({ enum: CERTIFIED_STONE_RECOVERY_ACTIONS })
  @IsIn(CERTIFIED_STONE_RECOVERY_ACTIONS)
  action!: ClaimCertifiedStoneDecision['action'];

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  inspectionNote!: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @MaxLength(150)
  certificateNumber!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  replacementGemstoneId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  consentEvidenceId?: string;
}

export class RecordClaimDecisionDto extends ClaimDecisionCommandDto {
  @ApiProperty({ enum: CLAIM_RESOLUTION_DECISIONS })
  @IsIn(CLAIM_RESOLUTION_DECISIONS)
  decision!: ClaimResolutionDecision;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  serviceCode?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  amount?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  refundTransactionId?: string;

  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  requestedSize?: number;

  @ApiPropertyOptional({ type: [ClaimCertifiedStoneDecisionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ClaimCertifiedStoneDecisionDto)
  certifiedStoneDecisions?: ClaimCertifiedStoneDecisionDto[];
}

class ClaimCustodyCommandDto extends ClaimCommandDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  conditionNote!: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  location!: string;
}

export class ClaimIntakeDto extends ClaimCustodyCommandDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ enum: ['INSPECTION', 'SERVICE', 'RETURN', 'STONE_CONSENT'] })
  @IsIn(['INSPECTION', 'SERVICE', 'RETURN', 'STONE_CONSENT'])
  purpose!: 'INSPECTION' | 'SERVICE' | 'RETURN' | 'STONE_CONSENT';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  inspectionEventId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  replacementGemstoneId?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  replacementCertificateNumber?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  certificateNo?: string;
}

export class ClaimCustodyDto extends ClaimCustodyCommandDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  expectedCustodyEventId!: string;

  @ApiProperty({ enum: ['TO_JEWELER', 'TO_STORE', 'RETAIN_RETURN'] })
  @IsIn(['TO_JEWELER', 'TO_STORE', 'RETAIN_RETURN'])
  action!: 'TO_JEWELER' | 'TO_STORE' | 'RETAIN_RETURN';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  holderId?: string;
}

export class CloseClaimDto extends ClaimDecisionCommandDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  resolutionNote!: string;
}

class ClaimImageSpecDto {
  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: string;

  @ApiProperty({ minimum: 1, maximum: 10000000 })
  @IsInt()
  @Min(1)
  @Max(10000000)
  sizeBytes!: number;
}

export class ClaimEvidenceUploadsDto {
  @ApiProperty({ type: [ClaimImageSpecDto], minItems: 1, maxItems: 5 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ClaimImageSpecDto)
  files!: ClaimImageSpecDto[];
}

export class ClaimTimelineQueryDto extends PaginationQueryDto {}
