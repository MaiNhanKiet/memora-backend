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
  DATA_RIGHTS_EXECUTION_STATES,
  DATA_RIGHTS_EXPORT_STATUSES,
  DATA_RIGHTS_STATUSES,
  DATA_RIGHTS_STEP_STATUSES,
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
  @ApiProperty({
    enum: DATA_RIGHTS_DECISIONS,
    description:
      'START runs the request in the background (from APPROVED, or again from FAILED); the request then ends COMPLETED, FAILED or REJECTED by itself. COMPLETE is no longer accepted (409). FAIL stays for a run that stopped without an outcome.',
  })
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

class DataRightsExecutionStepDto {
  @ApiProperty({
    description:
      'EXPORT_DATA: COLLECT_ACCOUNT, COLLECT_ORDERS, COLLECT_OPERATIONS, COLLECT_MEMORY, UPLOAD_ARCHIVE, SEND_LINK. DELETE_PERSONALIZATION_DATA: ERASE_PERSONALIZATION_SOURCES. DELETE_DIGITAL_MEMORY: ERASE_MEMORY_CARDS, REVOKE_MEMORY_ACCESS, DELETE_MEMORY_MEDIA, DELETE_MEMORY_CONTENTS. REVOKE_SHARED_ACCESS: REVOKE_MEMORY_ACCESS.',
  })
  code!: string;

  @ApiProperty({ enum: DATA_RIGHTS_STEP_STATUSES })
  status!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  startedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  finishedAt?: string;

  @ApiPropertyOptional({ description: 'Short result of the step.' })
  detail?: string;

  @ApiPropertyOptional({
    description:
      'Why the step failed, e.g. IAM_UNAVAILABLE, EXPORT_TOO_LARGE, REQUESTER_EMAIL_NOT_VERIFIED, PERSONALIZATION_NOT_LOCKED.',
  })
  errorCode?: string;
}

class DataRightsExecutionDto {
  @ApiProperty({ description: 'Increases with every START.' })
  attempt!: number;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  finishedAt?: string;

  @ApiProperty({ enum: DATA_RIGHTS_EXECUTION_STATES })
  state!: string;

  @ApiPropertyOptional()
  failureCode?: string;

  @ApiProperty({ type: [DataRightsExecutionStepDto] })
  steps!: DataRightsExecutionStepDto[];
}

class DataRightsExportInfoDto {
  @ApiProperty({
    enum: DATA_RIGHTS_EXPORT_STATUSES,
    description:
      'READY: the ZIP is stored and its signed link was (or will be) emailed to the verified requester. EXPIRED: the file was deleted after 7 days. The link itself is never returned.',
  })
  status!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty({ description: 'Files inside the ZIP (JSON and originals).' })
  fileCount!: number;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  emailedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  deletedAt?: string;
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

  @ApiPropertyOptional({
    type: [DataRightsAuditEntryDto],
    description:
      'Detail only. Execution entries: STEP_DONE, STEP_FAILED, AUTO_COMPLETE, AUTO_FAIL, AUTO_REJECT, EXPORT_EXPIRED.',
  })
  history?: DataRightsAuditEntryDto[];

  @ApiPropertyOptional({
    type: DataRightsExecutionDto,
    description: 'Progress of the background execution once started.',
  })
  execution?: DataRightsExecutionDto;

  @ApiPropertyOptional({
    type: DataRightsExportInfoDto,
    description: 'EXPORT_DATA only, once the archive is stored.',
  })
  exportInfo?: DataRightsExportInfoDto;
}
