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

export class ReturnRefundBreakdownDto {
  @ApiProperty({
    minimum: 0,
    description:
      'Ring price share of the locked Final Quote without the maintenance plan line.',
  })
  ringAmount!: number;

  @ApiProperty({
    minimum: 0,
    description:
      'Price of the ring maintenance plan in the locked Final Quote; 0 when the ring has none.',
  })
  maintenancePlanAmount!: number;

  @ApiProperty({
    description:
      'True when the plan price is part of suggestedRefundAmount: a plan exists and no claim has used or currently holds a plan use.',
  })
  maintenancePlanRefundable!: boolean;

  @ApiProperty({
    description:
      'True when a claim consumed a plan use or an open claim currently holds one.',
  })
  maintenancePlanUsed!: boolean;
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

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'Suggested refund for the Manager, never above maximumRefundAmount. The maintenance plan is cancelled with the claim; its price is suggested only while no claim used or holds a plan use. The Manager may enter any other amount up to maximumRefundAmount.',
  })
  suggestedRefundAmount?: number;

  @ApiPropertyOptional({ type: ReturnRefundBreakdownDto })
  breakdown?: ReturnRefundBreakdownDto;
}
