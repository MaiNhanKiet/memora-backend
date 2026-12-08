import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  ADMIN_PAYMENT_STAGES,
  ADMIN_PAYMENT_STATUSES,
  ADMIN_PAYMENT_TYPES,
  type ListAdminPaymentsRequest,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class ListAdminPaymentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  claimId?: string;

  @ApiPropertyOptional({ enum: ADMIN_PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(ADMIN_PAYMENT_STATUSES)
  status?: ListAdminPaymentsRequest['status'];

  @ApiPropertyOptional({
    enum: ADMIN_PAYMENT_STAGES,
    isArray: true,
    description:
      'Repeat the stages parameter to include multiple payment stages.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === undefined || Array.isArray(value) ? value : [value],
  )
  @IsArray()
  @ArrayMaxSize(ADMIN_PAYMENT_STAGES.length)
  @IsIn(ADMIN_PAYMENT_STAGES, { each: true })
  stages?: ListAdminPaymentsRequest['stages'];

  @ApiPropertyOptional({
    enum: ADMIN_PAYMENT_TYPES,
    description: 'Use PAYMENT for the Deposits and Final Payments tabs.',
  })
  @IsOptional()
  @IsIn(ADMIN_PAYMENT_TYPES)
  transactionType?: ListAdminPaymentsRequest['transactionType'];
}

export class RefundSettlementEvidenceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  transferReference!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Required to replace evidence that already exists: the evidenceRequestId currently on the refund. Otherwise the response is 409 with message EVIDENCE_EXISTS:<currentRequestId>. The replaced evidence is kept in the refund settlement history. Omitted on a first submission.',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? undefined : value,
  )
  @IsOptional()
  @IsUUID()
  expectedEvidenceRequestId?: string;
}
export class ConfirmRefundSettlementDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  expectedEvidenceRequestId!: string;
}
