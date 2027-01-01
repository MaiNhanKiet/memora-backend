import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import {
  recordAudit,
  recordAuditOnce,
} from '../../../shared/audit-trail/record-audit';
import type {
  NoticedOrder,
  ReceivedMoney,
} from '../application/received-money';

type Transaction = Prisma.TransactionClient;
type Amount = Pick<ReceivedMoney, 'amountVnd'>;

const AMOUNT_FIELDS: Readonly<Record<string, string>> = {
  DEPOSIT: 'deposit_vnd',
  BALANCE: 'balance_vnd',
  SERVICE_FEE: 'fee_vnd',
};

/** The payment is what came, so that this can be given back. */
export async function takeMoney(
  tx: Transaction,
  payment: payments,
  { amountVnd, paidAt, transactionCode }: Omit<ReceivedMoney, 'requestCode'>,
  now: Date,
): Promise<void> {
  await tx.payments.update({
    where: { id: payment.id },
    data: {
      status: 'SUCCEEDED',
      amount_vnd: amountVnd,
      paid_at: paidAt ?? now,
      transaction_code: transactionCode,
    },
  });
}

/** What was asked for and what came, as the audit log keeps it. */
export function amountChange(
  { payment_type, amount_vnd }: payments,
  { amountVnd }: Amount,
): Record<string, [number, number]> {
  return {
    [AMOUNT_FIELDS[payment_type]]: [Number(amount_vnd), Number(amountVnd)],
  };
}

/**
 * The order is over: the money is written down and goes back in the refunds. A completed order stays
 * completed (ORD-12).
 */
export async function keepForRefund(
  tx: Transaction,
  order: orders,
  payment: payments,
  money: Amount,
  now: Date,
): Promise<void> {
  const status = order.status === 'COMPLETED' ? 'COMPLETED' : 'REFUND_PENDING';
  await tx.orders.update({
    where: { id: order.id },
    data: { status, updated_at: now },
  });
  await recordAudit(tx, {
    action:
      payment.payment_type === 'DEPOSIT'
        ? 'ORDER_LATE_DEPOSIT'
        : 'ORDER_LATE_BALANCE',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, status],
      ...amountChange(payment, money),
    },
  });
}

/** Another amount than was asked for: written down once, however often PayOS says it. */
export async function recordOtherAmount(
  tx: Transaction,
  payment: payments,
  money: Amount,
): Promise<void> {
  await recordAuditOnce(tx, {
    action: 'ORDER_OTHER_AMOUNT_RECEIVED',
    entityType: 'orders',
    entityId: payment.order_id,
    changes: amountChange(payment, money),
  });
}

export async function noticedOrder(
  tx: Transaction,
  order: orders,
): Promise<NoticedOrder> {
  const customer = await tx.users.findUniqueOrThrow({
    where: { id: order.customer_id },
    select: { account_type: true },
  });
  return {
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
    isGuest: customer.account_type === 'GUEST',
  };
}
