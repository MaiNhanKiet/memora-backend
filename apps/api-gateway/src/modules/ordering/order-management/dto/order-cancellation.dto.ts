import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class RequestCancellationDto {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}

/** Customer cancellation request (POST /orders/:orderId/cancel-requests). */
export class CustomerCancellationRequestDto extends RequestCancellationDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'C3: succeeded PayOS payment whose payer receives the refund (GET /orders/{orderId}/refund-destinations). Required when the order was paid from 2+ accounts and automatic payouts are on.',
  })
  @IsOptional()
  @IsUUID()
  refundDestinationTransactionId?: string;
}

export class DecideCancellationDto extends RequestCancellationDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: string;

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'Required to APPROVE: the actual cost incurred, deducted from the refund. Send 0 (the default) when there is none; a non-zero cost needs costEvidence and, for a cancellation before the Production Lock, may not exceed what the order collected (409 CANCELLATION_COST_EXCEEDS_COLLECTED).',
  })
  @ValidateIf(
    (body: DecideCancellationDto, value: unknown) =>
      body.decision === 'APPROVE' || value !== undefined,
  )
  @IsInt()
  @Min(0)
  approvedCost?: number;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Reference to the evidence supporting the actual expense',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  costEvidence?: string;
}

export class OrderCancellationSummaryDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;
  @ApiProperty({
    enum: [
      'REQUESTED',
      'PROCESSING',
      'CANCELLED',
      'REJECTED',
      'REFUND_PENDING',
    ],
  })
  status!: string;
  @ApiProperty()
  orderStatus!: string;
  @ApiProperty({ format: 'date-time' })
  requestedAt!: string;
  @ApiProperty()
  reason!: string;
  @ApiPropertyOptional()
  requestedStage?: string;
  @ApiPropertyOptional()
  decisionStage?: string;
  @ApiPropertyOptional()
  decisionReason?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  decidedAt?: string;
  @ApiPropertyOptional()
  paymentCredit?: number;
  @ApiPropertyOptional()
  deductionAmount?: number;
  @ApiPropertyOptional()
  refundAmount?: number;
}

export class CancellationSuggestedCostItemDto {
  @ApiProperty({ enum: ['STOCK_LOT', 'CERTIFIED_GEMSTONE'] })
  kind!: string;
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  quantity!: number;
  @ApiPropertyOptional({ description: 'Absent when no cost is recorded' })
  unitCost?: number;
  @ApiProperty()
  amount!: number;
}

export class OrderCancellationDetailDto extends OrderCancellationSummaryDto {
  @ApiProperty({
    enum: [
      'AWAITING_DECISION',
      'STOPPING_PRODUCTION',
      'AWAITING_REFUND',
      'DONE',
    ],
    description:
      'STOPPING_PRODUCTION: approved and waiting for Operations to stop production; any Manager continues it with POST /admin/orders/{orderId}/cancel-requests/{requestId}/resume.',
  })
  step!: string;

  @ApiPropertyOptional({ description: 'Approved actual cost deducted' })
  approvedCost?: number;

  @ApiPropertyOptional({
    description: 'Evidence stored with a non-zero approvedCost',
  })
  costEvidence?: string;

  @ApiPropertyOptional({
    description: 'Last Operations or finish error while the request is stuck',
  })
  lastError?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  lastErrorAt?: string;

  @ApiPropertyOptional({
    description:
      'Read only. Cost of materials already issued to production for the order rings (consumed or allocated to started production). Labour is not included; the Manager adds it with evidence in approvedCost.',
  })
  suggestedCost?: number;

  @ApiPropertyOptional({ example: 'VND' })
  suggestedCostCurrency?: string;

  @ApiPropertyOptional({ type: () => [CancellationSuggestedCostItemDto] })
  suggestedCostItems?: CancellationSuggestedCostItemDto[];

  @ApiPropertyOptional({
    description: 'Present when an item has no recorded unit cost',
  })
  suggestedCostNote?: string;
}
