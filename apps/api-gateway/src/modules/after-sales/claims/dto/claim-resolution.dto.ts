import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsISO8601,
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
  CLAIM_EVIDENCE_MAX_BYTES,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_RESOLUTION_DECISIONS,
  CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
  CERTIFIED_STONE_RECOVERY_ACTIONS,
  type ClaimCertifiedStoneDecision,
  type ClaimStaffEvidenceContentType,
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
  @ApiProperty({
    minimum: 0,
    description:
      'evidenceRevision of the claim detail the manager saw (required for every decision, including CONFIRM_PROPOSAL). A different current value answers 409 CLAIM_EVIDENCE_CHANGED:<currentRevision>',
  })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedEvidenceRevision!: number;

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

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-12-20T17:00:00+07:00',
    description:
      'Target completion of the work (SLA COMPLETION milestone). Required for APPROVE_WARRANTY, APPROVE_PLAN_MAINTENANCE, APPROVE_PAID_MAINTENANCE, APPROVE_REWORK and APPROVE_REMAKE; rejected for other decisions. ISO-8601 with offset, later than now and at most 365 days ahead. 400 CLAIM_TARGET_COMPLETION_REQUIRED / CLAIM_TARGET_COMPLETION_INVALID.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  targetCompletionAt?: string;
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

  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: CLAIM_EVIDENCE_MAX_UPLOADS,
    description:
      'Upload ids from POST /admin/claims/:claimId/evidence/uploads, already PUT to storage. The first one is the custody evidence asset (the return receipt for RETURN, the signed consent for STONE_CONSENT)',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CLAIM_EVIDENCE_MAX_UPLOADS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  uploadIds!: string[];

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

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'TO_JEWELER only: the claim work order the caller saw. A different pick returns 409 WORK_ORDER_CHANGED:<id>',
  })
  @IsOptional()
  @IsUUID()
  expectedWorkOrderId?: string;
}

export class InitiateStaffClaimEvidenceUploadDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Becomes the uploadId. Repeating it signs the same upload again',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    enum: CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
    description: 'application/pdf is accepted for replacement consent only',
  })
  @IsIn(CLAIM_STAFF_EVIDENCE_CONTENT_TYPES)
  contentType!: ClaimStaffEvidenceContentType;

  @ApiProperty({ minimum: 1, maximum: CLAIM_EVIDENCE_MAX_BYTES })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CLAIM_EVIDENCE_MAX_BYTES)
  byteSize!: number;
}

export class RecordedClaimDecisionDto {
  @ApiProperty({ format: 'uuid', description: 'The requestId of the decision' })
  claimEventId!: string;

  @ApiProperty({
    minimum: 0,
    description: 'Send it as expectedDecisionVersion next',
  })
  decisionVersion!: number;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  processingStatus!: string;
}

export class ClaimCustodyReceiptDto {
  @ApiProperty({ format: 'uuid' })
  custodyEventId!: string;

  @ApiProperty({ enum: ['STORE'] })
  holder!: string;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'STONE_CONSENT only: the consent id for certifiedStoneDecisions',
  })
  evidenceId?: string;
}

export class RecordedClaimCustodyEventDto {
  @ApiProperty({ format: 'uuid' })
  custodyEventId!: string;

  @ApiProperty({ enum: ['STORE', 'JEWELER'] })
  from!: string;

  @ApiProperty({ enum: ['STORE', 'JEWELER', 'RETAINED'] })
  to!: string;

  @ApiProperty({ enum: ['STORE', 'JEWELER', 'RETAINED'] })
  holder!: string;

  @ApiProperty({ format: 'date-time' })
  handoffAt!: string;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;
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
