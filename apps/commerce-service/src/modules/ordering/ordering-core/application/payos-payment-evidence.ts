import { readPayosTransactionTime } from '../domain/p1-payment-time';
import type { OrderingPaymentTransactionRecord } from './ordering.repository';
import type { PayosPaymentInfo } from './payos.gateway';

export function readPaymentLinkId(metadata: unknown): string | undefined {
  if (
    metadata &&
    typeof metadata === 'object' &&
    'paymentLinkId' in metadata &&
    typeof metadata.paymentLinkId === 'string'
  ) {
    return metadata.paymentLinkId;
  }
  return undefined;
}

export function payosLookupEvidence(
  payment: OrderingPaymentTransactionRecord,
  info: PayosPaymentInfo | null,
) {
  const linkId = readPaymentLinkId(payment.metadataJson);
  if (
    !info ||
    info.orderCode !== Number(payment.providerOrderCode) ||
    info.amount !== payment.amount ||
    !info.id ||
    (linkId && info.id !== linkId)
  ) {
    return { kind: 'UNRESOLVED' } as const;
  }
  if (
    info.status === 'PAID' &&
    info.amountPaid === payment.amount &&
    info.amountRemaining === 0
  ) {
    const transfer: unknown =
      Array.isArray(info.transactions) && info.transactions.length === 1
        ? info.transactions[0]
        : undefined;
    const value =
      transfer !== null && typeof transfer === 'object' ? transfer : undefined;
    const reference =
      value &&
      'amount' in value &&
      value.amount === payment.amount &&
      'reference' in value &&
      typeof value.reference === 'string'
        ? value.reference
        : undefined;
    return {
      kind: 'PAID',
      reference,
      paidAt:
        reference && value && 'transactionDateTime' in value
          ? readPayosTransactionTime(value.transactionDateTime)
          : undefined,
    } as const;
  }
  if (
    ['CANCELLED', 'EXPIRED', 'FAILED'].includes(info.status) &&
    info.amountPaid === 0 &&
    info.amountRemaining === payment.amount
  ) {
    return { kind: 'UNPAID' } as const;
  }
  return { kind: 'UNRESOLVED' } as const;
}
