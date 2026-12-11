import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import {
  REFUND_PAYOUT_LIST_MAX_LIMIT,
  REFUND_PAYOUT_LIST_STATUSES,
} from '@app/contracts';

// C3 (WP10): refund destinations and PayOS Payout of a claim or cancellation refund.

export class ListRefundDestinationsQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Order whose payments are listed',
  })
  @IsUUID()
  orderId!: string;
}

export class CreateRefundPayoutBodyDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Idempotency key. A retry with the same value returns the stored payout and never sends a second transfer.',
  })
  @IsUUID()
  requestId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'verificationId from the payout preview. Required when account lookup is configured (valid 5 minutes, name must match the PayOS payer). Omit when lookup.mode is MANUAL.',
  })
  @IsOptional()
  @IsUUID()
  lookupVerificationId?: string;
}

export class RefundDestinationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Succeeded PayOS payment of the order',
  })
  sourceTransactionId!: string;
  @ApiProperty({ example: 'DEPOSIT_P1' })
  paymentStage!: string;
  @ApiProperty({ description: 'Amount of this payment (not a refund limit)' })
  amount!: number;
  @ApiProperty({ example: 'VND' })
  currency!: string;
  @ApiProperty({
    description: 'The payer account can receive an automatic payout',
  })
  eligible!: boolean;
  @ApiPropertyOptional({
    enum: [
      'BANK_DIRECTORY_UNAVAILABLE',
      'PAYOS_UNAVAILABLE',
      'PAYOS_MISMATCH',
      'PAYMENT_NOT_PAID',
      'PAYER_UNKNOWN',
      'AMOUNT_MISMATCH',
      'PAYER_ACCOUNT_INCOMPLETE',
      'BANK_UNKNOWN',
      'CONFLICTING_PAYERS',
    ],
  })
  ineligibleReason?: string;
  @ApiPropertyOptional({ example: '970436' })
  bankBin?: string;
  @ApiPropertyOptional({ example: 'Vietcombank' })
  bankName?: string;
  @ApiPropertyOptional({ example: '1234', description: 'Last 4 digits only' })
  accountLast4?: string;
  @ApiPropertyOptional({ description: 'Payer name reported by PayOS' })
  payerName?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  paidAt?: string;
}

export class RefundDestinationsDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;
  @ApiProperty({ type: () => [RefundDestinationDto] })
  destinations!: RefundDestinationDto[];
  @ApiProperty({
    description:
      'True with 2+ paying accounts (or one known account plus a payment whose payer is unknown): send refundDestinationTransactionId.',
  })
  selectionRequired!: boolean;
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Auto-selected destination when every payment came from one account',
  })
  defaultSourceTransactionId?: string;
  @ApiProperty()
  collectedAmount!: number;
  @ApiProperty()
  refundedAmount!: number;
  @ApiProperty({
    description:
      'Collected minus succeeded refunds: the most a payout to the chosen account may pay (not limited to what that account paid).',
  })
  refundableAmount!: number;
  @ApiProperty({ example: 'VND' })
  currency!: string;
  @ApiProperty({
    description: 'COMMERCE_PAYOS_PAYOUT_ENABLED and payout keys are set',
  })
  automaticPayoutEnabled!: boolean;
}

export class RefundPayoutViewDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'MEMORA payout id (use it for refresh); providerPayoutId is the PayOS id',
  })
  payoutId!: string;
  @ApiProperty({ format: 'uuid' })
  refundTransactionId!: string;
  @ApiProperty({ example: 'PENDING' })
  refundStatus!: string;
  @ApiProperty({ format: 'uuid' })
  sourceTransactionId!: string;
  @ApiProperty()
  referenceId!: string;
  @ApiPropertyOptional()
  providerPayoutId?: string;
  @ApiProperty()
  amount!: number;
  @ApiProperty({ example: 'VND' })
  currency!: string;
  @ApiPropertyOptional({ description: 'PayOS estimateCredit; paid by MEMORA' })
  estimatedFee?: number;
  @ApiProperty({ example: '970436' })
  toBin!: string;
  @ApiProperty({ example: '1234' })
  accountLast4!: string;
  @ApiPropertyOptional()
  recipientName?: string;
  @ApiProperty()
  lookupVerified!: boolean;
  @ApiProperty({
    enum: [
      'SUBMITTING',
      'PROCESSING',
      'UNKNOWN',
      'SUCCEEDED',
      'FAILED',
      'CANCELLED',
      'REJECTED',
      'REVERSED',
    ],
    description:
      'SUCCEEDED settles the refund like confirm-settlement. FAILED, CANCELLED, REJECTED and REVERSED return the refund to the manual transfer path.',
  })
  status!: string;
  @ApiPropertyOptional()
  approvalState?: string;
  @ApiPropertyOptional()
  errorCode?: string;
  @ApiPropertyOptional()
  bankReference?: string;
  @ApiProperty({ format: 'uuid' })
  requestedByUserId!: string;
  @ApiPropertyOptional({
    description:
      'RECONCILE_TIMEOUT: unresolved after 7 days, the worker stopped; PROVIDER_STATE_<status>: PayOS changed a final payout; REFUND_NOT_PENDING_AT_SUCCESS.',
  })
  attentionReason?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  nextCheckAt?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  submittedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The order of a cancellation refund',
  })
  orderId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'The claim of an after-sales refund',
  })
  claimId?: string;

  @ApiPropertyOptional({
    example: 'MB Bank',
    description:
      'Bank short name from the bank directory (payout list only, best effort)',
  })
  bankName?: string;
}

/** payout-wallet-and-reconcile: read-only PayOS payout wallet. */
export class PayoutWalletBalanceDto {
  @ApiProperty({ description: 'All PAYOS_PAYOUT_* keys are set' })
  configured!: boolean;

  @ApiProperty({ description: 'Configured and payouts are switched on' })
  enabled!: boolean;

  @ApiPropertyOptional({
    example: 1250000,
    description: 'Wallet balance; absent when configured is false',
  })
  balance?: number;

  @ApiPropertyOptional({ example: 'VND' })
  currency?: string;

  @ApiPropertyOptional({ description: 'Wallet account holder name' })
  accountName?: string;

  @ApiPropertyOptional({
    example: '1234',
    description: 'Last 4 digits only; the full number is never returned',
  })
  accountLast4?: string;

  @ApiProperty({ format: 'date-time' })
  checkedAt!: string;
}

export class ListRefundPayoutsDto {
  @ApiProperty({ type: [RefundPayoutViewDto] })
  items!: RefundPayoutViewDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ description: 'Payouts matching the status filter' })
  total!: number;

  @ApiProperty({
    description:
      'Payouts still SUBMITTING / PROCESSING / UNKNOWN, whatever the filter (badge)',
  })
  unresolvedCount!: number;
}

export class ListRefundPayoutsQueryDto {
  @ApiPropertyOptional({
    enum: REFUND_PAYOUT_LIST_STATUSES,
    isArray: true,
    description:
      'Repeat to include several statuses. Default: the unresolved ones (SUBMITTING, PROCESSING, UNKNOWN).',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === undefined || Array.isArray(value) ? value : [value],
  )
  @IsArray()
  @ArrayMaxSize(REFUND_PAYOUT_LIST_STATUSES.length)
  @IsIn(REFUND_PAYOUT_LIST_STATUSES, { each: true })
  status?: string[];

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: REFUND_PAYOUT_LIST_MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(REFUND_PAYOUT_LIST_MAX_LIMIT)
  limit = 20;
}

export class RefundPayoutDestinationDto {
  @ApiProperty({ format: 'uuid' })
  sourceTransactionId!: string;
  @ApiProperty({ enum: ['EXPLICIT', 'AUTO'] })
  selection!: string;
  @ApiProperty()
  bankBin!: string;
  @ApiProperty()
  bankName!: string;
  @ApiProperty({ description: 'Last 4 digits only' })
  accountLast4!: string;
  @ApiPropertyOptional()
  payerName?: string;
  @ApiPropertyOptional({
    description: 'How the customer confirmed a staff choice',
  })
  confirmationNote?: string;
}

export class RefundPayoutLookupDto {
  @ApiProperty({
    enum: ['REQUIRED', 'MANUAL', 'MISCONFIGURED'],
    description:
      'REQUIRED: send verificationId when creating. MANUAL: no lookup configured, the Manager confirms the destination. MISCONFIGURED: payouts are blocked.',
  })
  mode!: string;
  @ApiPropertyOptional({ enum: ['CASSO', 'VIETQR_LEGACY'] })
  provider?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  verificationId?: string;
  @ApiPropertyOptional()
  accountName?: string;
  @ApiPropertyOptional()
  nameMatches?: boolean;
  @ApiPropertyOptional({ format: 'date-time' })
  expiresAt?: string;
  @ApiPropertyOptional()
  errorCode?: string;
}

export class RefundPayoutBalanceDto {
  @ApiProperty()
  balance!: number;
  @ApiProperty({ example: 'VND' })
  currency!: string;
  @ApiProperty()
  sufficient!: boolean;
}

export class RefundPayoutFeeDto {
  @ApiPropertyOptional()
  estimatedFee?: number;
  @ApiPropertyOptional({ example: 'FEE_ESTIMATE_UNAVAILABLE' })
  errorCode?: string;
}

export class RefundPayoutPreviewDto {
  @ApiProperty({ format: 'uuid' })
  refundTransactionId!: string;
  @ApiProperty()
  refundStatus!: string;
  @ApiProperty()
  amount!: number;
  @ApiProperty({ example: 'VND' })
  currency!: string;
  @ApiProperty()
  payoutEnabled!: boolean;
  @ApiProperty()
  canSubmit!: boolean;
  @ApiProperty({
    type: [String],
    description:
      'Why the payout cannot be sent now, e.g. PAYOUT_DISABLED, PAYOUT_UNRESOLVED, REFUND_NOT_PENDING, MANUAL_SETTLEMENT_IN_PROGRESS, REFUND_DESTINATION_REQUIRED, PAYER_ACCOUNT_INCOMPLETE, BANK_UNKNOWN, CONFLICTING_PAYERS, ACCOUNT_LOOKUP_MISCONFIGURED, ACCOUNT_NAME_MISMATCH, PAYOUT_BALANCE_INSUFFICIENT.',
  })
  blockers!: string[];
  @ApiProperty({
    description:
      'Collected minus succeeded refunds and other payouts in flight',
  })
  refundableAmount!: number;
  @ApiPropertyOptional({
    type: () => RefundPayoutDestinationDto,
    nullable: true,
  })
  destination?: RefundPayoutDestinationDto | null;
  @ApiProperty({ type: () => RefundPayoutLookupDto })
  lookup!: RefundPayoutLookupDto;
  @ApiPropertyOptional({ type: () => RefundPayoutBalanceDto, nullable: true })
  balance?: RefundPayoutBalanceDto | null;
  @ApiPropertyOptional({ type: () => RefundPayoutFeeDto, nullable: true })
  fee?: RefundPayoutFeeDto | null;
  @ApiPropertyOptional({ type: () => RefundPayoutViewDto, nullable: true })
  latestPayout?: RefundPayoutViewDto | null;
}
