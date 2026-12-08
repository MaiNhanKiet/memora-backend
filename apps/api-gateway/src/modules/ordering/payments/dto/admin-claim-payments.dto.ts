import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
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
