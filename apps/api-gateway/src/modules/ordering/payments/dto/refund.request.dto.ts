import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateRefundRequestBodyDto {
  @ApiProperty({ example: 4500000 })
  @IsNumber()
  @Type(() => Number)
  refundAmount!: number;

  @ApiProperty({
    example: 'Customer requested order cancellation before machining stage',
  })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ example: 'Approved by Store Manager' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Return claim ID for refunds after handover',
  })
  @IsOptional()
  @IsUUID()
  claimId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'C3: succeeded PayOS payment of the order whose payer receives the refund (GET /admin/payments/refund-destinations). Required when the order was paid from 2+ accounts and automatic payouts are on; auto-selected with one account.',
  })
  @IsOptional()
  @IsUUID()
  refundDestinationTransactionId?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'C3: how the customer confirmed the destination (call, chat, at the counter). Required with refundDestinationTransactionId.',
  })
  @ValidateIf(
    (body: CreateRefundRequestBodyDto) =>
      body.refundDestinationTransactionId !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  refundDestinationNote?: string;
}

export class CreateRefundResponseDto {
  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  refundTransactionId!: string;

  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  originalTransactionId!: string;

  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  orderId!: string;

  @ApiProperty({ example: 4500000 })
  refundAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: 'SUCCEEDED' })
  status!: string;
}

export class GetReturnRefundLimitQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Claim with a verified ring return receipt.',
  })
  @IsUUID()
  claimId!: string;
}

export class ReturnRefundLimitDto {
  @ApiProperty({ format: 'uuid' })
  transactionId!: string;

  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  returnReceiptId!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    minimum: 0,
    description: 'Current refund ceiling for this payment and ring return.',
  })
  maximumRefundAmount!: number;
}
