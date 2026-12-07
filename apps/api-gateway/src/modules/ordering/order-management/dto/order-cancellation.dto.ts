import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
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

export class DecideCancellationDto extends RequestCancellationDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: string;

  @ApiPropertyOptional({ minimum: 0 })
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

export class OrderCancellationDetailDto extends OrderCancellationSummaryDto {
  @ApiProperty({
    enum: [
      'AWAITING_DECISION',
      'STOPPING_PRODUCTION',
      'AWAITING_REFUND',
      'DONE',
    ],
    description:
      'STOPPING_PRODUCTION: approved and waiting for Operations to stop production; repeat the decision (any Manager) to continue.',
  })
  step!: string;

  @ApiPropertyOptional({ description: 'Approved actual cost deducted' })
  approvedCost?: number;

  @ApiPropertyOptional({
    description: 'Last Operations or finish error while the request is stuck',
  })
  lastError?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  lastErrorAt?: string;
}
