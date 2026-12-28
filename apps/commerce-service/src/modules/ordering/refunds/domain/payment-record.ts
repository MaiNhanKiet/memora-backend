import type {
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
  RefundStage,
} from '@app/contracts';

/** What was sent to PayOS. `payout_snapshot`: once it is there, no other payout may be. */
export interface PayoutRecord {
  readonly bankBin: string;
  readonly bankName: string;
  readonly accountLast4: string;
  readonly recipientName?: string;
  /** The bank said the same name. */
  readonly nameVerified: boolean;
  readonly estimatedFeeVnd?: bigint;
  readonly submittedAt: Date;
}

export interface RefundRecord {
  readonly reason: string;
  readonly sourcePaymentId: string;
  readonly openedBy: { readonly userId: string; readonly fullName: string };
  readonly payout?: PayoutRecord;
  /** Of PayOS, once it has answered. */
  readonly payoutId?: string;
  readonly failureReason?: string;
  readonly evidenceAssetId?: string;
}

/** A payment as the staff see it. */
export interface PaymentRecord {
  readonly id: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly orderStatus: OrderStatus;
  readonly type: OrderPaymentType;
  readonly amountVnd: bigint;
  readonly status: OrderPaymentStatus;
  readonly requestCode?: string;
  readonly transactionCode?: string;
  readonly expiresAt?: Date;
  readonly paidAt?: Date;
  readonly createdAt: Date;
  /** Only of a REFUND. */
  readonly refund?: RefundRecord;
}

export type Refund = PaymentRecord & { readonly refund: RefundRecord };

export function isRefund(payment: PaymentRecord): payment is Refund {
  return payment.refund !== undefined;
}

export function refundStage(
  status: OrderPaymentStatus,
  { payout, payoutId }: RefundRecord,
): RefundStage {
  if (status === 'SUCCEEDED') return 'SUCCEEDED';
  if (status !== 'PENDING') return 'FAILED';
  if (!payout) return 'WAITING';
  return payoutId ? 'PROCESSING' : 'SENT';
}
