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

  @ApiProperty({ enum: ['INSPECTION', 'SERVICE', 'RETURN'] })
  @IsIn(['INSPECTION', 'SERVICE', 'RETURN'])
  purpose!: 'INSPECTION' | 'SERVICE' | 'RETURN';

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
