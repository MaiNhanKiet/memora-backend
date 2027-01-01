// gRPC contracts of the V3 orders and their payments, mirrors proto/ordering/v1/ordering.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink, CatalogIssue } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { CartItemStone, CartRing } from '../design/cart.grpc';
import type {
  DesignType,
  EngravingPlacement,
  StonePlacement,
} from '../design/design.grpc';
import type {
  DeliveryRequest,
  DeliveryShift,
  FaultParty,
  OrderDelivery,
} from '../fulfillment/order-delivery.grpc';
import type { PriceEstimateLine } from '../pricing/pricing.grpc';
import type { ReworkReason } from '../production/work-order.grpc';
import type { OrderShortage } from './shortage.grpc';

export const ORDERING_PACKAGE = 'memora.ordering.v1';
export const ORDER_SERVICE_NAME = 'OrderService';
export const ORDER_PAYMENT_SERVICE_NAME = 'OrderPaymentService';
export const ORDER_STAFF_SERVICE_NAME = 'OrderStaffService';

export const ORDER_STATUSES = [
  'PENDING_DEPOSIT',
  'PROCESSING',
  'READY_FOR_FULFILLMENT',
  'DELIVERY_FAILED',
  'REFUND_PENDING',
  'COMPLETED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FULFILLMENT_METHODS = ['DELIVERY', 'STORE_PICKUP'] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export const ORDER_PAYMENT_TYPES = [
  'DEPOSIT',
  'BALANCE',
  'REFUND',
  'SERVICE_FEE',
] as const;
export type OrderPaymentType = (typeof ORDER_PAYMENT_TYPES)[number];

export const ORDER_PAYMENT_STATUSES = [
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'EXPIRED',
] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

export const RING_ENGRAVING_STATUSES = [
  'WAITING_CONTENT',
  'WAITING_CONFIRM',
  'CONFIRMED',
] as const;
export type RingEngravingStatus = (typeof RING_ENGRAVING_STATUSES)[number];

export const RING_ITEM_STATUSES = [
  'PREPARING',
  'ASSIGNED',
  'IN_PRODUCTION',
  'PENDING_QC',
  'QC_PASSED',
] as const;
export type RingItemStatus = (typeof RING_ITEM_STATUSES)[number];

export const ORDER_WAITS = [
  /** A ring of a PROCESSING order waits for a part or a print. */
  'STOCK',
  'FINGERPRINT',
  /** The rings are ready: they are collected at the store, or need a delivery day. */
  'PICKUP',
  'DELIVERY_DATE',
] as const;
export type OrderWait = (typeof ORDER_WAITS)[number];

export const CUSTOMER_ACTIONS = [
  'PAY_DEPOSIT',
  'GIVE_FINGERPRINT',
  /** A ring with all its prints waits for the choice or the confirmation of the customer. */
  'CONFIRM_ENGRAVING',
  'DECIDE_SHORTAGE',
  /** The rings are ready and no delivery is on its way or being paid. */
  'CHOOSE_DELIVERY_DATE',
  /** The store proposed a delivery, see `deliveryRequest`. Choosing another day answers it too. */
  'ANSWER_DELIVERY_PROPOSAL',
  'PAY_BALANCE',
  /**
   * Paid in full: the rings wait in the store, and the order has a pickup code. With CHOOSE_DELIVERY_DATE the
   * customer does one of the two: the store did not manage the last delivery.
   */
  'COLLECT_AT_STORE',
] as const;
export type CustomerAction = (typeof CUSTOMER_ACTIONS)[number];

export const ORDER_COMPONENT_TYPES = [
  'PRESET_BLANK',
  'CUSTOM_BLANK',
  'GEMSTONE',
] as const;
export type OrderComponentType = (typeof ORDER_COMPONENT_TYPES)[number];

export const ORDER_TIMELINE_CODES = [
  'ORDER_PLACED',
  'DEPOSIT_PAID',
  'FULFILLMENT_CHANGED',
  'BALANCE_PAID',
  'DELIVERY_REQUESTED',
  'DELIVERY_REQUEST_ANSWERED',
  'DELIVERY_BOOKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'BACK_AT_STORE',
  'PARCEL_LOST',
  'ORDER_CANCELLED',
  'ORDER_COMPLETED',
] as const;
export type OrderTimelineCode = (typeof ORDER_TIMELINE_CODES)[number];

/** What happens to an order whose delivery failed. Cancelling is CancelPaidOrder. */
export const DELIVERY_FAILURE_ACTIONS = ['REDELIVER', 'REWORK'] as const;
export type DeliveryFailureAction = (typeof DELIVERY_FAILURE_ACTIONS)[number];

export const ORDER_LIMITS = {
  /** Cart items of one order. */
  ITEMS: 20,
  /** Technical limit: rings of one order. */
  RINGS: 100,
  NAME_LENGTH: 100,
  ADDRESS_LENGTH: 300,
  NOTE_LENGTH: 300,
  REASON_LENGTH: 500,
  URL_LENGTH: 500,
  SEARCH_LENGTH: 100,
  /** Of what a scanner sent. The code itself has 14 characters. */
  PICKUP_CODE_LENGTH: 40,
} as const;

/** A phone number of Vietnam, without spaces. */
export const RECIPIENT_PHONE_PATTERN = /^(?:\+84|0)\d{9,10}$/;

export const ORDER_REASONS = {
  /** 403: staff, or a guest without a verified email. */
  CUSTOMER_ONLY: 'ORDER_CUSTOMER_ONLY',
  /** 404: also for an order of somebody else. */
  NOT_FOUND: 'ORDER_NOT_FOUND',
  RING_NOT_FOUND: 'ORDER_RING_NOT_FOUND',
  PAYMENT_NOT_FOUND: 'ORDER_PAYMENT_NOT_FOUND',
  /** 412 with details: every problem, as `issues` of the preview. */
  ITEMS_NOT_AVAILABLE: 'ORDER_ITEMS_NOT_AVAILABLE',
  /** 409 with details: `message` of ORDER_CURRENT_TOTAL is the new total in VND. */
  PRICE_CHANGED: 'ORDER_PRICE_CHANGED',
  /** 409: something in the cart changed or was ordered in the meantime. */
  ITEMS_CHANGED: 'ORDER_ITEMS_CHANGED',
  /** 412: the customer has to agree to the engraving as it was shown. */
  ENGRAVING_NOT_CONFIRMED: 'ORDER_ENGRAVING_NOT_CONFIRMED',
  /** 409: the engraving is not the one that was shown. */
  ENGRAVING_CHANGED: 'ORDER_ENGRAVING_CHANGED',
  /** 412: the customer has to agree to come to the store for the fingerprint. */
  STORE_VISIT_NOT_ACCEPTED: 'ORDER_STORE_VISIT_NOT_ACCEPTED',
  /** 412: the customer has to agree to `unclaimedOrderDays` as the preview gives it now. */
  TERMS_NOT_ACCEPTED: 'ORDER_TERMS_NOT_ACCEPTED',
  /** 409: the deposit is paid; with rings that are ready, everything is. */
  ALREADY_PAID: 'ORDER_ALREADY_PAID',
  /** 409: the order waits for no deposit any more. */
  DEPOSIT_CLOSED: 'ORDER_DEPOSIT_CLOSED',
  /** 409: the QR of the balance ended or was made at the same moment. Try again. */
  BALANCE_CHANGED: 'ORDER_BALANCE_CHANGED',
  /** 412: the balance of a delivery is paid while its day is held. */
  DELIVERY_DATE_REQUIRED: 'DELIVERY_DATE_REQUIRED',
  /** 409: the rings are not ready, or the order is over. */
  NOT_READY: 'ORDER_NOT_READY',
  /** 412 with details: `message` of ORDER_REMAINING is what is left in VND. */
  NOT_PAID: 'ORDER_NOT_PAID',
  /** 409: the rings are delivered; the store gives them only after a delivery that failed or that it cancelled. */
  HANDOVER_IS_DELIVERY: 'HANDOVER_IS_DELIVERY',
  /** 409: the order has no pickup code now, see COLLECT_AT_STORE. */
  NO_PICKUP_CODE: 'ORDER_NO_PICKUP_CODE',
  /** 404: wrong, replaced, expired, used, or of another order. */
  PICKUP_CODE_INVALID: 'ORDER_PICKUP_CODE_INVALID',
  /** 429: this member of the staff sent too many wrong codes. */
  PICKUP_CODE_LOCKED: 'ORDER_PICKUP_CODE_LOCKED',
  /** 503: the codes cannot be read. The staff can still check the person. */
  PICKUP_CODE_UNAVAILABLE: 'ORDER_PICKUP_CODE_UNAVAILABLE',
  /** 409: the order is not DELIVERY_FAILED, or it was decided in another way. */
  NOT_DELIVERY_FAILED: 'ORDER_NOT_DELIVERY_FAILED',
  /** 409: the shipper has not brought the rings back. */
  PARCEL_NOT_BACK: 'ORDER_PARCEL_NOT_BACK',
  /**
   * 409 with details: the parcel is lost, so there is nothing to deliver and it is not the fault of the
   * customer. The rings are made again, or the order is cancelled.
   */
  PARCEL_LOST: 'ORDER_PARCEL_LOST',
  /** 412: which of the rings are worked on again. Not asked for a lost parcel: all of them. */
  REWORK_RINGS_REQUIRED: 'ORDER_REWORK_RINGS_REQUIRED',
  /** 409: the balance is paid, a delivery is booked, or the order is over. */
  FULFILLMENT_LOCKED: 'ORDER_FULFILLMENT_LOCKED',
  /** 412: see DELIVERY_ISSUES in the details. */
  DELIVERY_NOT_POSSIBLE: 'ORDER_DELIVERY_NOT_POSSIBLE',
  /** 503: PayOS is not configured or does not answer. */
  PAYMENT_UNAVAILABLE: 'PAYMENT_UNAVAILABLE',
  /** 503: the road distance cannot be measured. STORE_PICKUP works. */
  ROUTING_UNAVAILABLE: 'DELIVERY_ROUTING_UNAVAILABLE',
  /** 409: another refund of the order waits or was sent. One at a time (ORD-14). */
  REFUND_OPEN: 'ORDER_REFUND_OPEN',
  /** 409: more than what was paid minus what went back or is on its way (ORD-10). */
  REFUND_TOO_MUCH: 'ORDER_REFUND_TOO_MUCH',
  /** 409: the money did not come with this payment of the order. */
  REFUND_SOURCE_INVALID: 'ORDER_REFUND_SOURCE_INVALID',
  /** 412: only when the customer agreed to a ring without this engraving. */
  DROP_NOT_AGREED: 'ORDER_DROP_NOT_AGREED',
  /** 409: the order is over, or a refund is on its way. */
  CANCEL_NOT_POSSIBLE: 'ORDER_CANCEL_NOT_POSSIBLE',
  /** 412: less goes back than could, and the customer has to agree. */
  CANCEL_NEEDS_CUSTOMER_AGREEMENT: 'CANCEL_NEEDS_CUSTOMER_AGREEMENT',
  /** 412 with details: every part a Jeweler has, `field` is its allocation id. */
  CANCEL_NEEDS_PARTS_DECISION: 'CANCEL_NEEDS_PARTS_DECISION',
  /** 409: a Digital Memory goes with a fingerprint or a sound wave, and this ring has none. */
  MEMORY_NEEDS_ENGRAVING: 'MEMORY_NEEDS_ENGRAVING',
  /** 409: the deposit is not paid, the order is cancelled, or the ring was given back. */
  MEMORY_NOT_OPEN: 'ORDER_MEMORY_NOT_OPEN',
  /** 400: the signature of a webhook is wrong. */
  WEBHOOK_INVALID: 'PAYOS_WEBHOOK_INVALID',
} as const;

/** Code of the only detail of PRICE_CHANGED. */
export const ORDER_CURRENT_TOTAL = 'CURRENT_TOTAL_VND';
/** Code of the only detail of NOT_PAID. */
export const ORDER_REMAINING = 'REMAINING_VND';

/** Codes in `issues` of a preview besides those of the cart. */
export const ORDER_ISSUES = {
  /** A guest orders only Preset rings without an engraving (ORD-18). */
  GUEST_PRESET_ONLY: 'GUEST_PRESET_ONLY',
  /** ORDER_LIMITS.RINGS */
  TOO_MANY_RINGS: 'ORDER_TOO_MANY_RINGS',
} as const;

export const DELIVERY_ISSUES = {
  /** Beyond the last band of `delivery_fee_bands`, or no road leads there. */
  TOO_FAR: 'DELIVERY_POINT_TOO_FAR',
  /** The chosen point is too far from any road. */
  OFF_ROAD: 'DELIVERY_POINT_OFF_ROAD',
  /** Not in Ho Chi Minh City (FUL-01). */
  OUTSIDE_CITY: 'DELIVERY_OUTSIDE_CITY',
} as const;

export interface OrderAddress {
  address: string;
  /** 0 is not on the wire. */
  lat?: number;
  lng?: number;
  note?: string;
}

/** One ring without the cart. Exactly one of the three. */
export interface OrderBuyNow {
  ring?: CartRing;
  /** A saved Preset design of a signed-in customer. */
  designId?: string;
  /** A quote that is open. Placing the order accepts it. */
  quoteId?: string;
}

/** Exactly one of `itemIds` and `buyNow`. */
export interface OrderPreviewRequest {
  actor: VerifiedActor;
  itemIds?: string[];
  buyNow?: OrderBuyNow;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: OrderAddress;
}

export interface OrderPlaceRequest extends OrderPreviewRequest {
  recipientName: string;
  recipientPhone?: string;
  expectedTotalVnd?: string;
  engravingToken?: string;
  engravingConfirmed?: boolean;
  storeVisitAccepted?: boolean;
  /** `unclaimedOrderDays` of the preview. */
  acceptedUnclaimedDays?: number;
  returnUrl: string;
  cancelUrl: string;
}

export interface OrderAmounts {
  ringsVnd: string;
  deliveryFeeVnd: string;
  extraFeeVnd: string;
  totalVnd: string;
  depositVnd: string;
  paidVnd: string;
  remainingVnd: string;
}

interface EngravingContent {
  engravingType: string;
  zoneCode: string;
  text?: string;
  font?: string;
  heightMm?: number;
  style?: string;
  segmentStartMs?: number;
  sourceName?: string;
  /** A fingerprint that is taken in the store after the deposit. */
  needsStoreVisit?: boolean;
}

export interface PreviewEngraving extends EngravingContent {
  svg?: string;
}

export interface PreviewItem {
  itemId: string;
  designType: DesignType;
  designName?: string;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  coverImage?: CatalogAssetLink;
  stones?: CartItemStone[];
  quantity: number;
  unitPriceVnd?: string;
  subtotalVnd?: string;
  priceLines?: PriceEstimateLine[];
  issues?: CatalogIssue[];
  engravings?: PreviewEngraving[];
}

export interface OrderPreview {
  items?: PreviewItem[];
  amounts?: OrderAmounts;
  distanceKm?: number;
  issues?: CatalogIssue[];
  canOrder?: boolean;
  engravingToken?: string;
  needsStoreVisit?: boolean;
  pricedAt: string;
  /** `YYYY-MM-DD`, if the deposit is paid today. Absent with a fingerprint or without a quote. */
  expectedCompletionDate?: string;
  /** After so many days the store may cancel an order nobody comes for and keep the deposit. */
  unclaimedOrderDays: number;
}

export interface OrderPayment {
  paymentId: string;
  paymentType: OrderPaymentType;
  amountVnd: string;
  status: OrderPaymentStatus;
  requestCode?: string;
  /** Staff only. */
  transactionCode?: string;
  expiresAt?: string;
  paidAt?: string;
  createdAt: string;
}

/** The deposit or the balance, and how to pay it. */
export interface DepositPayment {
  payment: OrderPayment;
  /** A payment instruction: never log it. */
  qrCode?: string;
  checkoutUrl?: string;
}

export interface PlacedOrder {
  order: OrderDetail;
  deposit: DepositPayment;
}

export interface OrderEngraving extends EngravingContent {
  engravingId: string;
  status: RingEngravingStatus;
  artwork?: CatalogAssetLink;
  confirmedAt?: string;
  /** Custom only: a Preset has it in the zone of its template. */
  placement?: EngravingPlacement;
}

export interface OrderAllocation {
  allocationId: string;
  lotId: string;
  lotCode: string;
  quantity: number;
  status: 'RESERVED' | 'ISSUED';
}

export interface OrderComponent {
  componentId: string;
  componentType: OrderComponentType;
  sku?: string;
  name?: string;
  positionCode?: string;
  quantity: number;
  quantityHeld?: number;
  allocations?: OrderAllocation[];
}

export interface OrderStone {
  positionCode: string;
  gemstoneId: string;
  quantity: number;
  sku: string;
  name: string;
  /** Custom only, one per stone. */
  placements?: StonePlacement[];
}

/** AVAILABLE: the customer can turn it on. */
export const RING_MEMORY_STATES = ['ON', 'AVAILABLE'] as const;
export type RingMemoryOfOrder = (typeof RING_MEMORY_STATES)[number];

export interface OrderRing {
  ringItemId: string;
  itemNo: number;
  status: RingItemStatus;
  designId: string;
  designType: DesignType;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  weightG?: number;
  model?: CatalogAssetLink;
  /** This and the next three are for a 3D picture. Of a Preset; a Custom ring has only its model. */
  templateId?: string;
  materialId?: string;
  /** `#RRGGBB`, of the catalog as it is now. */
  materialColorHex?: string;
  /** Custom only. */
  glbScale?: number;
  stones?: OrderStone[];
  engravings?: OrderEngraving[];
  priceVnd: string;
  priceLines?: PriceEstimateLine[];
  quoteId?: string;
  serialNo?: string;
  /** `YYYY-MM-DD`. Of a Preset absent before the deposit and before its fingerprint is confirmed. */
  expectedCompletionDate?: string;
  /** From the day the customer has the ring. */
  warrantyExpiresAt?: string;
  /** Absent: this ring has no Digital Memory and cannot get one now. */
  memoryState?: RingMemoryOfOrder;
  /** This and the next two are for staff only. */
  components?: OrderComponent[];
  waitingForStock?: boolean;
  /** The last time it had to be made again. */
  rework?: OrderRingRework;
}

export interface OrderRingRework {
  reason: ReworkReason;
  /** What the Manager wrote. */
  note: string;
  decidedAt: string;
}

export interface OrderCustomer {
  userId: string;
  fullName: string;
  accountType: 'REGISTERED' | 'GUEST';
  email?: string;
}

export interface OrderDetail {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  fulfillmentMethod: FulfillmentMethod;
  recipientName: string;
  recipientPhone?: string;
  deliveryAddress?: OrderAddress;
  amounts: OrderAmounts;
  rings?: OrderRing[];
  payments?: OrderPayment[];
  customerActions?: CustomerAction[];
  cancelReason?: string;
  createdAt: string;
  completedAt?: string;
  updatedAt: string;
  /** Staff only. */
  customer?: OrderCustomer;
  /** Parts that are missing now, the oldest first. */
  shortages?: OrderShortage[];
  /** Newest first, without those that were cancelled. */
  deliveries?: OrderDelivery[];
  /** COMPLETED: who took the rings. */
  receivedBy?: string;
  /** The open one, or the last one that was answered. */
  deliveryRequest?: DeliveryRequest;
  /** Until then the customer can ask for this afternoon. Absent when it is not possible now. */
  sameDayUntil?: string;
  /** `YYYY-MM-DD`: the store took this booked day back, and the customer has not picked another. */
  dayCancelledByStore?: string;
  /** With COLLECT_AT_STORE: the delivery fee that goes back when the customer comes for the rings. */
  feeBackAtPickupVnd?: string;
  /** `YYYY-MM-DD`, of the ring that is finished last. Absent while one of them has no day. */
  expectedCompletionDate?: string;
  /** Staff only: from then on the order can be cancelled without giving the deposit back. */
  depositKeepableFrom?: string;
}

export interface OrderListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: OrderStatus;
}

export interface OrderStaffListRequest {
  pagination: GrpcPaginationRequest;
  status?: OrderStatus;
  search?: string;
  waiting?: OrderWait;
}

export interface OrderListItem {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  fulfillmentMethod: FulfillmentMethod;
  ringCount: number;
  firstRingName: string;
  totalVnd: string;
  createdAt: string;
  depositExpiresAt?: string;
  /** As in `OrderDetail`. */
  customerActions?: CustomerAction[];
  /** `YYYY-MM-DD` and half of the day of a delivery that is booked or on its way. */
  deliveryDate?: string;
  deliveryShift?: DeliveryShift;
  /** The next ones are for staff only. */
  recipientName?: string;
  recipientPhone?: string;
  waitingForStock?: boolean;
  waitingForFingerprint?: boolean;
}

export interface OrderRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface OrderStaffRequest {
  orderId: string;
}

export interface OrderEngravingDropRequest extends OrderRequest {
  ringItemId: string;
  zoneCode: string;
  reason: string;
  customerAgreed?: boolean;
}

export interface OrderRingRequest extends OrderRequest {
  ringItemId: string;
}

export interface OrderPaymentRequest extends OrderRequest {
  paymentId: string;
}

export interface OrderCancelRequest extends OrderRequest {
  reason?: string;
}

export interface OrderFulfillmentRequest extends OrderRequest {
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: OrderAddress;
  recipientName: string;
  recipientPhone?: string;
}

export interface OrderTimeline {
  items?: { code: OrderTimelineCode; at: string }[];
}

export interface OrderEvent {
  eventId: string;
  action: string;
  at: string;
  /** Absent: the system. */
  actor?: { userId: string; fullName: string };
  changesJson?: string;
}

export interface OrderEventListResponse {
  items?: OrderEvent[];
}

export interface OrderPaymentListResponse {
  items?: OrderPayment[];
}

export interface DepositOpenRequest extends OrderRequest {
  returnUrl: string;
  cancelUrl: string;
}

export interface OrderHandoverRequest extends OrderRequest {
  recipientName: string;
  recipientChecked?: boolean;
  ringsChecked?: boolean;
  note?: string;
  /** As it was scanned. It is used up. Without it the staff checked who it is. */
  pickupCode?: string;
}

export interface OrderPickupCodeCheckRequest {
  /** Too many wrong ones are counted for each member of the staff. */
  actor: VerifiedActor;
  code: string;
}

/** Whoever shows it gets the rings: never log it. */
export interface OrderPickupCode {
  code: string;
  expiresAt: string;
}

export interface OrderRingsRefuseRequest extends OrderRequest {
  /** What is wrong; the Jeweler reads it. */
  reason: string;
  /** When the order has more than one ring. */
  ringItemIds?: string[];
}

export interface DeliveryFailureResolveRequest extends OrderRequest {
  action: DeliveryFailureAction;
  /** The final one: it takes the place of what was written before. */
  faultParty: FaultParty;
  note: string;
  /** REWORK, when the order has more than one ring. */
  ringItemIds?: string[];
}

export interface PayosNoticeRequest {
  dataJson: string;
  signature: string;
}

export interface PayosNoticeResponse {
  applied?: boolean;
  orderId?: string;
  paymentId?: string;
  amountVnd?: string;
}

/** 0 is not on the wire. */
export interface OrderStageCounts {
  pendingDeposit?: number;
  processing?: number;
  readyForFulfillment?: number;
  deliveryFailed?: number;
  refundPending?: number;
  completed?: number;
  cancelled?: number;
}

/** 0 is not on the wire. */
export interface OrderActionCounts {
  waitingForStock?: number;
  waitingForFingerprint?: number;
  readyToAssign?: number;
  refundPending?: number;
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface OrderServiceClient {
  previewOrder: Call<OrderPreviewRequest, OrderPreview>;
  placeOrder: Call<OrderPlaceRequest, PlacedOrder>;
  listOrders: Call<OrderListRequest, PaginatedGrpcResult<OrderListItem>>;
  getOrder: Call<OrderRequest, OrderDetail>;
  getOrderTimeline: Call<OrderRequest, OrderTimeline>;
  getOrderRing: Call<OrderRingRequest, OrderRing>;
  cancelOrder: Call<OrderCancelRequest, OrderDetail>;
  changeFulfillment: Call<OrderFulfillmentRequest, OrderDetail>;
  getOrderPickupCode: Call<OrderRequest, OrderPickupCode>;
  renewOrderPickupCode: Call<OrderRequest, OrderPickupCode>;
  enableRingMemory: Call<OrderRingRequest, OrderRing>;
}

export interface OrderPaymentServiceClient {
  openDeposit: Call<DepositOpenRequest, DepositPayment>;
  openBalance: Call<DepositOpenRequest, DepositPayment>;
  listOrderPayments: Call<OrderRequest, OrderPaymentListResponse>;
  getOrderPayment: Call<OrderPaymentRequest, OrderPayment>;
  handlePayosWebhook: Call<PayosNoticeRequest, PayosNoticeResponse>;
}

export interface OrderStaffServiceClient {
  listStaffOrders: Call<
    OrderStaffListRequest,
    PaginatedGrpcResult<OrderListItem>
  >;
  getOrderStageCounts: Call<Record<string, never>, OrderStageCounts>;
  getOrderActionCounts: Call<Record<string, never>, OrderActionCounts>;
  getStaffOrder: Call<OrderStaffRequest, OrderDetail>;
  listOrderEvents: Call<OrderStaffRequest, OrderEventListResponse>;
  dropOrderEngraving: Call<OrderEngravingDropRequest, OrderDetail>;
  handOverOrder: Call<OrderHandoverRequest, OrderDetail>;
  checkOrderPickupCode: Call<OrderPickupCodeCheckRequest, OrderDetail>;
  refuseOrderRings: Call<OrderRingsRefuseRequest, OrderDetail>;
  resolveDeliveryFailure: Call<DeliveryFailureResolveRequest, OrderDetail>;
}
