import type {
  BankAccount,
  PayerProblem,
  PayoutBlocker,
  PayoutBlockerCode,
  RefundProgress,
  StaffPayment,
} from '@app/contracts';
import {
  refundStage,
  type PaymentRecord,
  type RefundRecord,
} from '../domain/payment-record';
import { last4, type Payer } from '../domain/refund-destination';

const MESSAGES: Readonly<Record<PayoutBlockerCode | PayerProblem, string>> = {
  REFUND_CLOSED: 'Khoản hoàn này đã xong hoặc đã lỗi',
  REFUND_PAYOUT_SENT: 'Lệnh chi đã được gửi',
  PAYOUT_UNAVAILABLE: 'Chưa bật chi tiền qua PayOS, hãy chuyển khoản tay',
  ACCOUNT_LOOKUP_MISCONFIGURED: 'Cấu hình tra tên tài khoản chưa đúng',
  ACCOUNT_LOOKUP_UNSUPPORTED_BANK: 'Ngân hàng này không cho tra tên tài khoản',
  ACCOUNT_LOOKUP_FAILED: 'Không tra được tên tài khoản, hãy thử lại',
  ACCOUNT_NAME_MISMATCH: 'Tên tài khoản không khớp với người đã trả tiền',
  PAYER_NAME_MISSING: 'PayOS không cho biết tên người đã trả tiền',
  PAYOUT_BALANCE_UNAVAILABLE: 'Không đọc được số dư tài khoản chi',
  PAYOUT_BALANCE_INSUFFICIENT: 'Số dư tài khoản chi không đủ',
  PAYOS_UNAVAILABLE: 'PayOS không trả lời, hãy thử lại',
  PAYMENT_NOT_PAID: 'PayOS không có khoản tiền đã nhận này',
  PAYER_UNKNOWN: 'PayOS không cho biết ai đã trả tiền',
  AMOUNT_MISMATCH: 'Các lần chuyển khoản không khớp với số tiền đã nhận',
  PAYER_ACCOUNT_INCOMPLETE: 'PayOS không cho biết số tài khoản đã trả tiền',
  BANK_UNKNOWN: 'Không xác định được ngân hàng đã trả tiền',
  CONFLICTING_PAYERS: 'Khoản này được trả từ nhiều tài khoản',
  BANK_DIRECTORY_UNAVAILABLE: 'Không đọc được danh sách ngân hàng',
};

export function toBlocker(
  code: PayoutBlockerCode | PayerProblem,
): PayoutBlocker {
  return { code, message: MESSAGES[code] };
}

export function toBankAccount({
  bank,
  accountNumber,
  accountName,
}: Payer): BankAccount {
  return {
    bankName: bank.shortName,
    accountLast4: last4(accountNumber),
    accountName,
  };
}

export function toStaffPayment(payment: PaymentRecord): StaffPayment {
  const { refund } = payment;
  return {
    paymentId: payment.id,
    orderId: payment.orderId,
    orderCode: payment.orderCode,
    orderStatus: payment.orderStatus,
    paymentType: payment.type,
    amountVnd: String(payment.amountVnd),
    status: payment.status,
    requestCode: payment.requestCode,
    transactionCode: payment.transactionCode,
    expiresAt: payment.expiresAt?.toISOString(),
    paidAt: payment.paidAt?.toISOString(),
    createdAt: payment.createdAt.toISOString(),
    refund: refund && toProgress(payment, refund),
  };
}

function toProgress(
  { status }: PaymentRecord,
  refund: RefundRecord,
): RefundProgress {
  const { payout, payoutId } = refund;
  return {
    stage: refundStage(status, refund),
    reason: refund.reason,
    sourcePaymentId: refund.sourcePaymentId,
    openedBy: { ...refund.openedBy },
    payout: payout && {
      bankName: payout.bankName,
      accountLast4: payout.accountLast4,
      recipientName: payout.recipientName,
      nameVerified: payout.nameVerified,
      estimatedFeeVnd: payout.estimatedFeeVnd?.toString(),
      submittedAt: payout.submittedAt.toISOString(),
      payoutId,
    },
    failureReason: refund.failureReason,
    evidenceAssetId: refund.evidenceAssetId,
  };
}
