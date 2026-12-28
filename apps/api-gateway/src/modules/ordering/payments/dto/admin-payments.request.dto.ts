import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ORDER_LIMITS,
  ORDER_PAYMENT_STATUSES,
  ORDER_PAYMENT_TYPES,
  REFUND_LIMITS,
  type OrderPaymentStatus,
  type OrderPaymentType,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ListAdminPaymentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ORDER_PAYMENT_TYPES })
  @IsOptional()
  @IsIn(ORDER_PAYMENT_TYPES)
  type?: OrderPaymentType;

  @ApiPropertyOptional({ enum: ORDER_PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(ORDER_PAYMENT_STATUSES)
  status?: OrderPaymentStatus;

  @ApiPropertyOptional({
    example: 'MEM7K2M9PAB',
    maxLength: ORDER_LIMITS.SEARCH_LENGTH,
    description: 'A part of the order code, or of the code of the bank',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ORDER_LIMITS.SEARCH_LENGTH)
  search?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-12-01',
    description:
      'First day, in Vietnam. Of the day the money moved, or the payment was made while nothing was paid.',
  })
  @IsOptional()
  @Matches(DAY)
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-12-31',
    description: 'Last day, included',
  })
  @IsOptional()
  @Matches(DAY)
  to?: string;
}

export class PaymentSummaryQueryDto {
  @ApiProperty({
    format: 'date',
    example: '2026-12-01',
    description: 'First day, in Vietnam',
  })
  @Matches(DAY)
  from!: string;

  @ApiProperty({
    format: 'date',
    example: '2026-12-31',
    description: 'Last day, included',
  })
  @Matches(DAY)
  to!: string;
}

export class OpenRefundBodyDto {
  @ApiProperty({
    example: 690000,
    minimum: 1,
    description: 'At most `refundableVnd` of the refund destinations',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountVnd!: number;

  @ApiProperty({
    example: 'Tiền cọc đến sau khi đơn đã hết hạn',
    maxLength: ORDER_LIMITS.REASON_LENGTH,
    description: 'The customer reads it on the receipt',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  reason!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The payment whose bank account gets the money. Absent: the last one that came in.',
  })
  @IsOptional()
  @IsUUID()
  sourcePaymentId?: string;
}

export class SendPayoutBodyDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'The Manager has checked the name of the account. Needed when `nameCheck` of the preview is TO_CONFIRM.',
  })
  @IsOptional()
  @IsBoolean()
  confirmAccountName?: boolean;
}

export class ConfirmManualRefundBodyDto {
  @ApiProperty({
    example: 'FT26363123456789',
    maxLength: REFUND_LIMITS.TRANSACTION_CODE_LENGTH,
    description: 'Of the bank, from the transfer',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(REFUND_LIMITS.TRANSACTION_CODE_LENGTH)
  transactionCode!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Picture of the transfer: a private file of type IMAGE, uploaded by the same Manager with `POST /assets/uploads`',
  })
  @IsUUID()
  evidenceAssetId!: string;
}

export class MarkPayoutFailedBodyDto {
  @ApiProperty({
    example: 'PayOS xác nhận không có lệnh chi này',
    maxLength: ORDER_LIMITS.REASON_LENGTH,
    description: 'What was found out. It becomes the reason of the failure.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  note!: string;
}
