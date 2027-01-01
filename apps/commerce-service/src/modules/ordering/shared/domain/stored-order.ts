import type {
  DeliveryRequest,
  DeliveryShift,
  PricedEngravingType,
  FulfillmentMethod,
  OrderComponentType,
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
  PriceEstimateLine,
  RingEngravingStatus,
  RingMemoryOfOrder,
  RingItemStatus,
} from '@app/contracts';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';
import type { DesignConfig } from '../../../shared/ring-designs/design-config';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';
import type { DeliveryTry } from './delivery-progress';
import { ofOrder } from './refundable';
import type { StoredShortage } from './shortage';

export interface DeliveryPoint {
  readonly address: string;
  readonly lat: number;
  readonly lng: number;
  readonly note?: string;
}

/** The claim can be of somebody who was given the ring: the buyer sees nothing of that payment. */
export interface PaidFee {
  readonly requesterId?: string;
  /** What came with it and nobody asked for, and still has to go back. */
  readonly extraVnd: bigint;
}

export interface StoredPayment {
  readonly id: string;
  readonly type: OrderPaymentType;
  readonly amountVnd: bigint;
  readonly status: OrderPaymentStatus;
  readonly requestCode?: string;
  readonly transactionCode?: string;
  readonly expiresAt?: Date;
  readonly paidAt?: Date;
  /** Of a REFUND: what kind of payment it gives back. */
  readonly refundOf?: OrderPaymentType;
  /** Of a REFUND: a claim gives this money back for its ring. FAILED: the claim still waits for it. */
  readonly isForReturn?: boolean;
  /** Of a REFUND: the fee of a repair in it, which is no money of the order. */
  readonly feeBackVnd?: bigint;
  /** Of a SERVICE_FEE and of a refund of one. */
  readonly fee?: PaidFee;
  readonly createdAt: Date;
}

export interface StoredDelivery extends DeliveryTry {
  readonly id: string;
  /** `YYYY-MM-DD` */
  readonly deliveryDate: string;
  readonly shift: DeliveryShift;
  readonly trip?: { readonly id: string; readonly code: string };
  /** When it is expected to arrive, once the customer was told. */
  readonly announcedAt?: Date;
  readonly deliveredAt?: Date;
  readonly failureReason?: string;
  /** `returnedAt` is when the store wrote down that the rings are lost. */
  readonly isLost: boolean;
}

export interface StoredEngraving {
  readonly id: string;
  readonly engravingType: PricedEngravingType;
  readonly zoneCode: string;
  readonly status: RingEngravingStatus;
  readonly hasSource: boolean;
  /** Absent when it was deleted. */
  readonly sourceName?: string;
  readonly text?: string;
  readonly font?: string;
  readonly heightMm?: number;
  readonly style?: string;
  readonly segmentStartMs?: number;
  readonly artworkAssetId?: string;
  readonly confirmedAt?: Date;
}

export interface StoredComponent {
  readonly id: string;
  readonly componentType: OrderComponentType;
  /** Absent for CUSTOM_BLANK. */
  readonly item?: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
  };
  readonly positionCode?: string;
  readonly quantity: number;
  /** Reserved or issued. */
  readonly allocations: readonly {
    readonly allocationId: string;
    readonly lotId: string;
    readonly lotCode: string;
    readonly quantity: number;
    readonly status: 'RESERVED' | 'ISSUED';
  }[];
}

/** For a 3D picture. A Preset has no placements: the zones of its template say where things are. */
export interface RingLook extends Pick<
  DesignConfig,
  'glbScale' | 'stones' | 'engravings'
> {
  /** Preset only. */
  readonly templateId?: string;
  readonly materialId?: string;
  /** Of the catalog as it is now. */
  readonly materialColorHex?: string;
}

export interface StoredRing {
  readonly id: string;
  readonly itemNo: number;
  readonly status: RingItemStatus;
  readonly design: OrderedDesign;
  readonly look?: RingLook;
  readonly priceVnd: bigint;
  readonly priceLines: readonly PriceEstimateLine[];
  readonly quoteId?: string;
  readonly serialNo?: string;
  readonly warrantyExpiresAt?: Date;
  /** `YYYY-MM-DD`. The day the customer was told. Of a Preset only after `withCompletionDays`. */
  readonly promisedDay?: string;
  /** `YYYY-MM-DD`, of its work in the workshop. */
  readonly dueDay?: string;
  /** Its Digital Memory. */
  readonly memoryState?: RingMemoryOfOrder;
  readonly components: readonly StoredComponent[];
  readonly engravings: readonly StoredEngraving[];
}

export interface StoredOrder {
  readonly id: string;
  readonly orderCode: string;
  readonly customer: {
    readonly userId: string;
    readonly fullName: string;
    readonly accountType: 'REGISTERED' | 'GUEST';
    readonly email?: string;
  };
  readonly status: OrderStatus;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly recipientName: string;
  readonly recipientPhone?: string;
  readonly address?: DeliveryPoint;
  readonly deliveryFeeVnd: bigint;
  readonly extraFeeVnd: bigint;
  readonly cancelReason?: string;
  readonly createdAt: Date;
  readonly completedAt?: Date;
  readonly updatedAt: Date;
  readonly rings: readonly StoredRing[];
  /** Oldest first. */
  readonly payments: readonly StoredPayment[];
  /** The open ones, oldest first. */
  readonly shortages: readonly (StoredShortage & {
    /** Another stone of the shop can take its place now. */
    readonly hasSubstitute: boolean;
  })[];
  /** Newest first, without those that were cancelled. */
  readonly deliveries: readonly StoredDelivery[];
  /** `YYYY-MM-DD`, see `LastDelivery`. */
  readonly dayCancelledByStore?: string;
  /** The open one, or the last one that was answered. */
  readonly deliveryRequest?: DeliveryRequest;
  /** COMPLETED: who took the rings. */
  readonly receivedBy?: string;
}

/** The open or paid one; of an order that is over, the last one. */
export function depositOfOrder({
  payments,
}: Pick<StoredOrder, 'payments'>): StoredPayment | undefined {
  return payments.filter(({ type }) => type === 'DEPOSIT').at(-1);
}

export function openBalanceOf({
  id: orderId,
  payments,
}: Pick<StoredOrder, 'id' | 'payments'>): OpenBalance | undefined {
  const balance = payments.find(
    ({ type, status }) => type === 'BALANCE' && status === 'PENDING',
  );
  return balance?.requestCode
    ? { orderId, paymentId: balance.id, requestCode: balance.requestCode }
    : undefined;
}

/** Money of the order that came in, minus what went back. Fees of a claim are not part of it. */
export function paidOf({
  payments,
}: {
  readonly payments: readonly Pick<
    StoredPayment,
    'type' | 'status' | 'amountVnd' | 'refundOf' | 'feeBackVnd'
  >[];
}): bigint {
  const isOfOrder = (type?: OrderPaymentType) =>
    type === 'DEPOSIT' || type === 'BALANCE';
  return payments.reduce((sum, payment) => {
    const { type, status, amountVnd, refundOf } = payment;
    if (status !== 'SUCCEEDED') return sum;
    if (isOfOrder(type)) return sum + amountVnd;
    return isOfOrder(refundOf) ? sum - ofOrder(payment) : sum;
  }, 0n);
}

/** What went back for rings that were given back after the handover. */
export function returnedOf(
  payments: readonly Pick<
    StoredPayment,
    'isForReturn' | 'status' | 'amountVnd' | 'feeBackVnd'
  >[],
  counted: readonly OrderPaymentStatus[] = ['SUCCEEDED'],
): bigint {
  return payments.reduce(
    (sum, payment) =>
      payment.isForReturn && counted.includes(payment.status)
        ? sum + ofOrder(payment)
        : sum,
    0n,
  );
}

export function needsStoreVisit(
  engraving: Pick<StoredEngraving, 'engravingType' | 'hasSource'>,
): boolean {
  return engraving.engravingType === 'FINGERPRINT' && !engraving.hasSource;
}

export function heldOf({ allocations }: StoredComponent): number {
  return allocations.reduce((sum, { quantity }) => sum + quantity, 0);
}

/** The same question as `MISSING_STOCK`. A blank from the workshop is not in the stock. */
export function isMissingStock(ring: StoredRing): boolean {
  return ring.components.some(
    (part) =>
      part.componentType !== 'CUSTOM_BLANK' && heldOf(part) < part.quantity,
  );
}
