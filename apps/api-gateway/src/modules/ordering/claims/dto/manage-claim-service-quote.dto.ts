import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ManageClaimServiceQuoteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({ enum: ['ISSUE', 'REVISE', 'VOID'] })
  @IsIn(['ISSUE', 'REVISE', 'VOID'])
  action!: 'ISSUE' | 'REVISE' | 'VOID';

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  decisionEventId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expectedQuoteId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 99 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  quantity?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    maxLength: 64,
    description:
      'previewToken from POST service-quotes/preview (ISSUE or REVISE only). If the price, decision, quote status or the paid/pending service-fee payments changed since the preview, nothing is written and the call fails with 409 QUOTE_PREVIEW_CHANGED:<current token>.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedPreviewToken?: string;
}

export class PreviewClaimServiceQuoteDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored; lets the client send the same body as ISSUE/REVISE',
  })
  @IsOptional()
  @IsUUID('4')
  requestId?: string;

  @ApiProperty({ enum: ['ISSUE', 'REVISE'] })
  @IsIn(['ISSUE', 'REVISE'])
  action!: 'ISSUE' | 'REVISE';

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  decisionEventId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required for REVISE: the current quote',
  })
  @IsOptional()
  @IsUUID()
  expectedQuoteId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 99 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  quantity?: number;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Ignored' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ClaimServiceQuotePreviewLineDto {
  @ApiProperty({ example: 'SERVICE_RESIZE' })
  code!: string;

  @ApiProperty({ example: 'RESIZE' })
  description!: string;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({ description: 'VND' })
  unitAmount!: number;

  @ApiProperty({ description: 'VND' })
  amount!: number;
}

export class ClaimServiceQuotePreviewDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ format: 'uuid' })
  decisionEventId!: string;

  @ApiProperty()
  decisionVersion!: number;

  @ApiProperty({ example: 'PAID_MAINTENANCE_APPROVED' })
  decisionCode!: string;

  @ApiProperty({ example: 'RESIZE' })
  serviceCode!: string;

  @ApiPropertyOptional({ description: 'Resize only' })
  requestedSize?: number;

  @ApiProperty({ type: [ClaimServiceQuotePreviewLineDto] })
  lines!: ClaimServiceQuotePreviewLineDto[];

  @ApiProperty({ description: 'VND' })
  totalAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    description:
      'Net service-fee credit already paid on the claim that counts toward this quote',
  })
  creditApplied!: number;

  @ApiProperty({ description: 'What the customer would still have to pay' })
  amountDue!: number;

  @ApiProperty({
    description:
      'Credit above the new total; refunded when the customer accepts the quote',
  })
  surplusAmount!: number;

  @ApiProperty({
    enum: ['NEW', 'INCREASE', 'DECREASE', 'SAME'],
    description: 'Versus the current open quote (NEW when there is none)',
  })
  impact!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  currentQuoteId?: string;

  @ApiPropertyOptional()
  currentQuoteVersion?: number;

  @ApiPropertyOptional()
  currentQuoteTotal?: number;

  @ApiProperty({
    description:
      'Send as expectedPreviewToken on ISSUE/REVISE to detect price or decision changes',
  })
  previewToken!: string;
}

export class DeclineClaimServiceQuoteDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
