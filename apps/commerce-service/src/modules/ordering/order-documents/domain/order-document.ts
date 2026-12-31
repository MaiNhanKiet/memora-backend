import type { OrderDocumentType, PriceEstimateLine } from '@app/contracts';
import {
  paidOf,
  returnedOf,
  type StoredOrder,
  type StoredPayment,
} from '../../shared/domain/stored-order';

/** What one receipt or invoice says. */
export interface OrderDocument {
  readonly type: OrderDocumentType;
  readonly orderId: string;
  readonly orderCode: string;
  readonly orderedAt: Date;
  /** The one it is made for. */
  readonly payment: PaidPart;
  /** Up to and with that one, oldest first. */
  readonly payments: readonly PaidPart[];
  /** Absent for a guest who gave no name. */
  readonly buyerName?: string;
  readonly recipientName: string;
  readonly recipientPhone?: string;
  readonly isDelivered: boolean;
  readonly address?: string;
  readonly rings: readonly DocumentRing[];
  readonly ringsVnd: bigint;
  readonly deliveryFeeVnd: bigint;
  readonly extraFeeVnd: bigint;
  readonly totalVnd: bigint;
  readonly paidVnd: bigint;
  /** Below 0: too much was paid. */
  readonly remainingVnd: bigint;
}

export interface PaidPart {
  readonly label: string;
  /** Below 0: it went back. */
  readonly amountVnd: bigint;
  readonly paidAt: Date;
}

export interface DocumentRing {
  readonly itemNo: number;
  readonly name: string;
  /** Material, size and engravings. */
  readonly facts: string;
  readonly serialNo?: string;
  readonly priceVnd: bigint;
  readonly priceLines: readonly PriceEstimateLine[];
}

type Done = StoredPayment & { readonly paidAt: Date };

/** What IAM calls a guest who gave no name: it says nothing on paper. */
const NO_NAME = 'Khách hàng';
const LABELS = {
  DEPOSIT: 'Tiền cọc',
  BALANCE: 'Tiền còn lại',
  REFUND: 'Hoàn tiền',
} as const;
const ENGRAVINGS = {
  TEXT: 'khắc chữ',
  SOUNDWAVE: 'khắc sóng âm',
  FINGERPRINT: 'khắc vân tay',
} as const;

/** The payments that have a document: what a buyer paid for the order itself. */
export function documentedPayments({ payments }: StoredOrder): Done[] {
  return payments.filter(isDone).filter(isMoneyIn);
}

/**
 * The order right after this payment, so it says the same whenever it is made. The one that leaves
 * nothing to pay gives the invoice.
 */
export function orderDocument(
  order: StoredOrder,
  paymentId: string,
): OrderDocument | undefined {
  const payment = documentedPayments(order).find(({ id }) => id === paymentId);
  if (!payment) return undefined;
  const known = order.payments
    .filter(isDone)
    .filter(({ fee }) => !fee)
    .filter(({ id, paidAt }) => id === paymentId || paidAt < payment.paidAt)
    .sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
  const ringsVnd = order.rings.reduce((sum, ring) => sum + ring.priceVnd, 0n);
  const { deliveryFeeVnd, extraFeeVnd } = order;
  const totalVnd = ringsVnd + deliveryFeeVnd + extraFeeVnd;
  const paidVnd = paidOf({ payments: known });
  const remainingVnd = totalVnd - returnedOf(known) - paidVnd;
  const buyerName = order.customer.fullName;
  return {
    type: remainingVnd > 0n ? 'RECEIPT' : 'INVOICE',
    orderId: order.id,
    orderCode: order.orderCode,
    orderedAt: order.createdAt,
    payment: paidPart(payment),
    payments: known.map(paidPart),
    ...(buyerName !== NO_NAME && { buyerName }),
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    isDelivered: order.fulfillmentMethod === 'DELIVERY',
    address: order.address?.address,
    rings: order.rings.map(({ design, engravings, ...ring }) => ({
      itemNo: ring.itemNo,
      name: design.templateName || 'Nhẫn',
      facts: [
        design.materialName,
        design.ringSizeCode && `cỡ ${design.ringSizeCode}`,
        ...engravings.map(({ engravingType }) => ENGRAVINGS[engravingType]),
      ]
        .filter(Boolean)
        .join(', '),
      serialNo: ring.serialNo,
      priceVnd: ring.priceVnd,
      priceLines: ring.priceLines,
    })),
    ringsVnd,
    deliveryFeeVnd,
    extraFeeVnd,
    totalVnd,
    paidVnd,
    remainingVnd,
  };
}

/** ASCII, so every mail program shows it. */
export function documentFileName({
  type,
  orderCode,
}: Pick<OrderDocument, 'type' | 'orderCode'>): string {
  return `MEMORA-${type === 'INVOICE' ? 'hoa-don' : 'bien-nhan'}-${orderCode}.pdf`;
}

function isDone(payment: StoredPayment): payment is Done {
  return payment.status === 'SUCCEEDED' && payment.paidAt !== undefined;
}

function isMoneyIn({ type }: StoredPayment): boolean {
  return type === 'DEPOSIT' || type === 'BALANCE';
}

function paidPart({ type, amountVnd, paidAt }: Done): PaidPart {
  return {
    label: type === 'SERVICE_FEE' ? '' : LABELS[type],
    amountVnd: type === 'REFUND' ? -amountVnd : amountVnd,
    paidAt,
  };
}
