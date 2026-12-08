import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DATA_RIGHTS_DECISIONS,
  DATA_RIGHTS_STATUSES,
  DATA_RIGHTS_TYPES,
  type DecideDataRightsRequest,
  type ListDataRightsRequestsRequest,
  type SubmitDataRightsRequest,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class SubmitDataRightsDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Reuse this ID when retrying the same request.',
  })
  @IsUUID()
  requestId!: string;

  @ApiProperty({ enum: DATA_RIGHTS_TYPES })
  @IsIn(DATA_RIGHTS_TYPES)
  requestType!: SubmitDataRightsRequest['requestType'];
}

export class ListDataRightsRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DATA_RIGHTS_STATUSES })
  @IsOptional()
  @IsIn(DATA_RIGHTS_STATUSES)
  status?: ListDataRightsRequestsRequest['status'];
}

export class DecideDataRightsDto {
  @ApiProperty({ enum: DATA_RIGHTS_DECISIONS })
  @IsIn(DATA_RIGHTS_DECISIONS)
  decision!: DecideDataRightsRequest['decision'];

  @ApiProperty({
    minimum: 0,
    description: 'Current case revision from the admin detail response.',
  })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedRevision!: number;

  @ApiProperty({
    maxLength: 1000,
    description: 'Administrative reason for the decision or hold.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}

export class SubmittedDataRightsCaseDto {
  @ApiProperty({ format: 'uuid' })
  caseId!: string;

  @ApiProperty()
  requestNo!: string;

  @ApiProperty({ enum: DATA_RIGHTS_TYPES })
  requestType!: string;

  @ApiProperty({ enum: DATA_RIGHTS_STATUSES })
  status!: string;

  @ApiProperty()
  revision!: number;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

class DataRightsAuditEntryDto {
  @ApiProperty()
  action!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  actorUserId?: string;

  @ApiPropertyOptional()
  reason?: string;
}

export class AdminDataRightsCaseDto extends SubmittedDataRightsCaseDto {
  @ApiProperty({ format: 'uuid' })
  requesterCustomerIdentityId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  assignedAdminUserId?: string;

  @ApiPropertyOptional()
  holdReason?: string;

  @ApiPropertyOptional()
  decisionReason?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  decidedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;

  @ApiPropertyOptional({ type: [DataRightsAuditEntryDto] })
  history?: DataRightsAuditEntryDto[];
}
