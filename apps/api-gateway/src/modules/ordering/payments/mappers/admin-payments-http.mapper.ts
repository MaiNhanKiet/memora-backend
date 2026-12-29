import { toSafeInt64 } from '@app/common';
import type {
  BankAccount,
  PaymentSummary,
  PaymentTotal,
  PayoutAccount,
  PayoutPreview,
  RefundDestinations,
  RefundProgress,
  SentPayout,
  StaffPayment,
} from '@app/contracts';
import type {
  BankAccountDto,
  PaymentSummaryDto,
  PaymentTotalDto,
  PayoutAccountDto,
  PayoutPreviewDto,
  RefundDestinationsDto,
  RefundProgressDto,
  SentPayoutDto,
  StaffPaymentDto,
} from '../dto/admin-payments.response.dto';
import { toOrderPaymentDto } from './order-payment-http.mapper';

export function toStaffPaymentDto(payment: StaffPayment): StaffPaymentDto {
  return {
    ...toOrderPaymentDto(payment),
    orderId: payment.orderId,
    orderCode: payment.orderCode,
    orderStatus: payment.orderStatus,
    transactionCode: payment.transactionCode ?? null,
    refund: payment.refund ? toRefundProgressDto(payment.refund) : null,
  };
}

export function toPaymentSummaryDto(
  summary: PaymentSummary,
): PaymentSummaryDto {
  return {
    deposits: toTotalDto(summary.deposits),
    balances: toTotalDto(summary.balances),
    serviceFees: toTotalDto(summary.serviceFees),
    refunds: toTotalDto(summary.refunds),
    inVnd: toSafeInt64(summary.inVnd),
    outVnd: toSafeInt64(summary.outVnd),
    netVnd: toSafeInt64(summary.netVnd),
    refundsToSend: toTotalDto(summary.refundsToSend),
    refundsSent: toTotalDto(summary.refundsSent),
  };
}

export function toRefundDestinationsDto({
  refundableVnd,
  openRefundId,
  items = [],
}: RefundDestinations): RefundDestinationsDto {
  return {
    refundableVnd: toSafeInt64(refundableVnd),
    openRefundId: openRefundId ?? null,
    items: items.map((item) => ({
      paymentId: item.paymentId,
      paymentType: item.paymentType,
      amountVnd: toSafeInt64(item.amountVnd),
      paidAt: item.paidAt,
      refundableVnd: item.refundableVnd
        ? toSafeInt64(item.refundableVnd)
        : null,
      account: item.account ? toBankAccountDto(item.account) : null,
      problem: item.problem ?? null,
    })),
  };
}

export function toPayoutPreviewDto(preview: PayoutPreview): PayoutPreviewDto {
  const { payment, account, feeVnd, balanceVnd, blockers = [] } = preview;
  return {
    payment: toStaffPaymentDto(payment),
    account: account ? toBankAccountDto(account) : null,
    nameCheck: preview.nameCheck ?? null,
    nameAtBank: preview.nameAtBank ?? null,
    feeVnd: toAmount(feeVnd),
    balanceVnd: toAmount(balanceVnd),
    blockers: blockers.map(({ code, message }) => ({ code, message })),
    canSend: preview.canSend ?? false,
  };
}

export function toPayoutAccountDto(account: PayoutAccount): PayoutAccountDto {
  return {
    balanceVnd: toSafeInt64(account.balanceVnd),
    accountName: account.accountName ?? null,
    accountLast4: account.accountLast4 ?? null,
    canSend: account.canSend ?? false,
  };
}

function toRefundProgressDto(refund: RefundProgress): RefundProgressDto {
  const { openedBy, payout } = refund;
  return {
    stage: refund.stage,
    reason: refund.reason,
    sourcePaymentId: refund.sourcePaymentId,
    openedBy: { userId: openedBy.userId, fullName: openedBy.fullName },
    payout: payout ? toSentPayoutDto(payout) : null,
    failureReason: refund.failureReason ?? null,
    evidenceAssetId: refund.evidenceAssetId ?? null,
  };
}

function toSentPayoutDto(payout: SentPayout): SentPayoutDto {
  return {
    bankName: payout.bankName,
    accountLast4: payout.accountLast4,
    recipientName: payout.recipientName ?? null,
    nameVerified: payout.nameVerified ?? false,
    estimatedFeeVnd: toAmount(payout.estimatedFeeVnd),
    submittedAt: payout.submittedAt,
    payoutId: payout.payoutId ?? null,
  };
}

function toBankAccountDto(account: BankAccount): BankAccountDto {
  return {
    bankName: account.bankName,
    accountLast4: account.accountLast4,
    accountName: account.accountName ?? null,
  };
}

function toTotalDto({ count, amountVnd }: PaymentTotal): PaymentTotalDto {
  return { count: count ?? 0, amountVnd: toSafeInt64(amountVnd ?? 0) };
}

function toAmount(value: string | undefined): number | null {
  return value === undefined ? null : toSafeInt64(value);
}
