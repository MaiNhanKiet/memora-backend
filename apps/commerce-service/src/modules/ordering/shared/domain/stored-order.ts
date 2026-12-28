import type {
  DesignType,
  PricedEngravingType,
  FulfillmentMethod,
  OrderComponentType,
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
  PriceEstimateLine,
  RingEngravingStatus,
  RingItemStatus,
} from '@app/contracts';
import type { StoredShortage } from './shortage';

export interface DeliveryPoint {
  readonly address: string;
  readonly lat: number;
  readonly lng: number;
  readonly note?: string;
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
  readonly createdAt: Date;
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
    readonly lotId: string;
    readonly lotCode: string;
    readonly quantity: number;
    readonly status: 'RESERVED' | 'ISSUED';
  }[];
}

/** `design_snapshot`: what was ordered, whatever happens to the catalog. */
export interface OrderedDesign {
  readonly designId: string;
  readonly designType: DesignType;
  readonly templateName: string;
  readonly materialName: string;
  readonly ringSizeCode: string;
  readonly weightG?: number;
  readonly glbAssetId?: string;
}

export interface StoredRing {
  readonly id: string;
  readonly itemNo: number;
  readonly status: RingItemStatus;
  readonly design: OrderedDesign;
  readonly priceVnd: bigint;
  readonly priceLines: readonly PriceEstimateLine[];
  readonly quoteId?: string;
  readonly serialNo?: string;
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
  readonly recipientPhone: string;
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
  readonly shortages: readonly StoredShortage[];
}

/** The open or paid one; of an order that is over, the last one. */
export function depositOfOrder({
  payments,
}: Pick<StoredOrder, 'payments'>): StoredPayment | undefined {
  return payments.filter(({ type }) => type === 'DEPOSIT').at(-1);
}

/** Money of the order that came in, minus what went back. Fees of a claim are not part of it. */
export function paidOf({ payments }: Pick<StoredOrder, 'payments'>): bigint {
  const isOfOrder = (type?: OrderPaymentType) =>
    type === 'DEPOSIT' || type === 'BALANCE';
  return payments.reduce((sum, { type, status, amountVnd, refundOf }) => {
    if (status !== 'SUCCEEDED') return sum;
    if (isOfOrder(type)) return sum + amountVnd;
    return isOfOrder(refundOf) ? sum - amountVnd : sum;
  }, 0n);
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
