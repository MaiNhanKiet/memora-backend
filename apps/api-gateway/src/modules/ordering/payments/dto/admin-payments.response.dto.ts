import { ApiProperty } from '@nestjs/swagger';
import {
  NAME_CHECKS,
  ORDER_PAYMENT_TYPES,
  ORDER_STATUSES,
  PAYER_PROBLEMS,
  PAYOUT_BLOCKERS,
  REFUND_STAGES,
  type NameCheck,
  type OrderPaymentType,
  type OrderStatus,
  type PayerProblem,
  type PayoutBlockerCode,
  type RefundStage,
} from '@app/contracts';
import { OrderPaymentDto } from './order-payment.dto';

class RefundOpenerDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Nguyễn An' })
  fullName!: string;
}

export class SentPayoutDto {
  @ApiProperty({ example: 'VietinBank' })
  bankName!: string;

  @ApiProperty({
    example: '4321',
    description: 'The whole number is never kept or shown',
  })
  accountLast4!: string;

  @ApiProperty({ type: String, nullable: true, example: 'NGUYEN VAN AN' })
  recipientName!: string | null;

  @ApiProperty({
    description: 'The bank said the same name. False: a Manager confirmed it.',
  })
  nameVerified!: boolean;

  @ApiProperty({ type: Number, nullable: true, example: 1100 })
  estimatedFeeVnd!: number | null;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Of PayOS. Null: it has not answered yet.',
  })
  payoutId!: string | null;
}

export class RefundProgressDto {
  @ApiProperty({
    enum: REFUND_STAGES,
    description:
      'WAITING: a Manager has to send it or pay it by hand. SENT: no answer yet, it is asked for again by itself. PROCESSING: PayOS has it. FAILED: open another refund.',
  })
  stage!: RefundStage;

  @ApiProperty({ example: 'Tiền cọc đến sau khi đơn đã hết hạn' })
  reason!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'The payment whose bank account gets the money',
  })
  sourcePaymentId!: string;

  @ApiProperty({ type: RefundOpenerDto })
  openedBy!: RefundOpenerDto;

  @ApiProperty({
    type: SentPayoutDto,
    nullable: true,
    description: 'Null: nothing was sent through PayOS',
  })
  payout!: SentPayoutDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'PAYOS_20: Tài khoản nhận không hợp lệ',
    description: 'FAILED',
  })
  failureReason!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Paid by hand: the picture of the transfer. Only the account that uploaded it can open it.',
  })
  evidenceAssetId!: string | null;
}

export class StaffPaymentDto extends OrderPaymentDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ enum: ORDER_STATUSES })
  orderStatus!: OrderStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '4711',
    description: 'Of the bank. It can be 4 digits and is not unique.',
  })
  transactionCode!: string | null;

  @ApiProperty({
    type: RefundProgressDto,
    nullable: true,
    description: 'Only of a REFUND',
  })
  refund!: RefundProgressDto | null;
}

export class PaymentTotalDto {
  @ApiProperty({ example: 2 })
  count!: number;

  @ApiProperty({ example: 1380000 })
  amountVnd!: number;
}

export class PaymentSummaryDto {
  @ApiProperty({ type: PaymentTotalDto })
  deposits!: PaymentTotalDto;

  @ApiProperty({ type: PaymentTotalDto })
  balances!: PaymentTotalDto;

  @ApiProperty({ type: PaymentTotalDto, description: 'Fees of claims' })
  serviceFees!: PaymentTotalDto;

  @ApiProperty({ type: PaymentTotalDto })
  refunds!: PaymentTotalDto;

  @ApiProperty({
    example: 1380000,
    description: 'Deposits, balances and service fees',
  })
  inVnd!: number;

  @ApiProperty({ example: 690000, description: 'Refunds' })
  outVnd!: number;

  @ApiProperty({
    example: 690000,
    description: '`inVnd` minus `outVnd`. It can be negative.',
  })
  netVnd!: number;

  @ApiProperty({
    type: PaymentTotalDto,
    description: 'Now, whatever the period: refunds a Manager has to send',
  })
  refundsToSend!: PaymentTotalDto;

  @ApiProperty({
    type: PaymentTotalDto,
    description: 'Now, whatever the period: sent, and without a result yet',
  })
  refundsSent!: PaymentTotalDto;
}

export class BankAccountDto {
  @ApiProperty({ example: 'VietinBank' })
  bankName!: string;

  @ApiProperty({ example: '4321' })
  accountLast4!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'NGUYEN VAN AN',
    description: 'As PayOS received it. Null: PayOS did not say it.',
  })
  accountName!: string | null;
}

export class RefundDestinationDto {
  @ApiProperty({ format: 'uuid' })
  paymentId!: string;

  @ApiProperty({ enum: ORDER_PAYMENT_TYPES })
  paymentType!: OrderPaymentType;

  @ApiProperty({ example: 690000 })
  amountVnd!: number;

  @ApiProperty({ format: 'date-time' })
  paidAt!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 150000,
    description:
      'Only of a SERVICE_FEE: what of it nobody asked for. It is not a part of `refundableVnd` of the order.',
  })
  refundableVnd!: number | null;

  @ApiProperty({
    type: BankAccountDto,
    nullable: true,
    description: 'Null: `problem` says why it is not known',
  })
  account!: BankAccountDto | null;

  @ApiProperty({
    enum: PAYER_PROBLEMS,
    nullable: true,
    description:
      'A refund to this payment can only be paid by hand. PAYOS_UNAVAILABLE and BANK_DIRECTORY_UNAVAILABLE pass by themselves.',
  })
  problem!: PayerProblem | null;
}

export class RefundDestinationsDto {
  @ApiProperty({
    example: 690000,
    description:
      'What a new refund can be at most. While the order goes on: only what was paid more than it costs.',
  })
  refundableVnd!: number;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The refund that is open: no other can be opened',
  })
  openRefundId!: string | null;

  @ApiProperty({
    type: [RefundDestinationDto],
    description: 'The payments that came in, oldest first',
  })
  items!: RefundDestinationDto[];
}

export class PayoutBlockerDto {
  @ApiProperty({ enum: [...PAYOUT_BLOCKERS, ...PAYER_PROBLEMS] })
  code!: PayoutBlockerCode | PayerProblem;

  @ApiProperty({
    example: 'Số dư tài khoản chi không đủ',
    description: 'Vietnamese, ready to show',
  })
  message!: string;
}

export class PayoutPreviewDto {
  @ApiProperty({ type: StaffPaymentDto })
  payment!: StaffPaymentDto;

  @ApiProperty({
    type: BankAccountDto,
    nullable: true,
    description: 'Who gets the money. Null: see `blockers`.',
  })
  account!: BankAccountDto | null;

  @ApiProperty({
    enum: NAME_CHECKS,
    nullable: true,
    description:
      'MATCHED: the bank says the same name. TO_CONFIRM: ask the Manager and send `confirmAccountName`. Null: see `blockers`.',
  })
  nameCheck!: NameCheck | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'NGUYEN VAN AN',
    description: 'What the bank calls the holder, when it was asked',
  })
  nameAtBank!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1100,
    description: 'MEMORA pays it. Null: PayOS did not say it.',
  })
  feeVnd!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 50000000,
    description: 'Of the account the payouts are paid from',
  })
  balanceVnd!: number | null;

  @ApiProperty({ type: [PayoutBlockerDto] })
  blockers!: PayoutBlockerDto[];

  @ApiProperty({ description: 'Nothing is in the way' })
  canSend!: boolean;
}

export class PayoutAccountDto {
  @ApiProperty({ example: 50000000 })
  balanceVnd!: number;

  @ApiProperty({ type: String, nullable: true, example: 'CONG TY MEMORA' })
  accountName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '0009' })
  accountLast4!: string | null;

  @ApiProperty({
    description: 'False: payouts are switched off, refunds are paid by hand',
  })
  canSend!: boolean;
}
