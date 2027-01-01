import type {
  DeliveryNextStep,
  OrderAmounts,
  OrderDelivery,
  OrderDetail,
  OrderEngraving,
  OrderPayment,
  OrderRing,
  OrderRingRework,
  OrderShortage,
} from '@app/contracts';
import { arrivalWindow } from '../../../shared/deliveries/arrival-window';
import { cutoffOf } from '../../../shared/deliveries/delivery-days';
import { settledTimes } from '../../../shared/deliveries/lost-parcels';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import {
  toWireEngravingPlacement,
  toWirePlacement,
} from '../../../shared/ring-designs/wire-placement';
import type { ReworkNote } from '../../../shared/ring-production/rework-notes';
import { lastCompletionDay } from '../domain/completion-day';
import { customerActions, type OrderTodo } from '../domain/customer-actions';
import {
  deliveryProgress,
  isFeeOwed,
  isFetchable,
  isStoreOnly,
} from '../domain/delivery-progress';
import { orderAmounts } from '../domain/order-amounts';
import { choicesFor, isAnswered } from '../domain/shortage';
import {
  depositOfOrder,
  heldOf,
  isMissingStock,
  needsStoreVisit,
  paidOf,
  returnedOf,
  type RingLook,
  type StoredDelivery,
  type StoredEngraving,
  type StoredOrder,
  type StoredPayment,
  type StoredRing,
} from '../domain/stored-order';

export interface OrderViewer {
  readonly links: AssetLinks;
  readonly now: Date;
  /** Staff also see the customer, the stock and the codes of the bank. */
  readonly isStaff: boolean;
}

export interface OrderDetailViewer extends OrderViewer {
  /** See `failureLimit`. */
  readonly maxFailures: number;
  /** `delivery_cutoff_time`, when a day is booked and the setting can be read. */
  readonly cutoffTime?: string;
  /** Until when the customer can ask for this afternoon, when that is possible. */
  readonly sameDayUntil?: Date;
  /** The last decision first. None for the customer. */
  readonly reworkNotes: readonly ReworkNote[];
  /** Not for the customer. */
  readonly depositKeepableFrom?: Date;
}

export function toOrderDetail(
  order: StoredOrder,
  viewer: OrderDetailViewer,
): OrderDetail {
  const { customer } = order;
  const todo = todoOf(order, viewer.maxFailures);
  const actions = customerActions(todo, viewer.now);
  // A day that is only offered is in `deliveryRequest`.
  const deliveries = order.deliveries.filter(
    ({ status }) => status !== 'PROPOSED',
  );
  return {
    orderId: order.id,
    orderCode: order.orderCode,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    deliveryAddress: order.address && { ...order.address },
    amounts: amountsOf(order),
    rings: order.rings.map((ring) => ({
      ...toOrderRing(order, ring, viewer),
      rework: reworkOf(ring, viewer.reworkNotes),
    })),
    payments: order.payments.map((payment) =>
      toOrderPayment(payment, viewer.isStaff),
    ),
    customerActions: actions,
    cancelReason: order.cancelReason,
    createdAt: order.createdAt.toISOString(),
    completedAt: order.completedAt?.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    customer: viewer.isStaff ? { ...customer } : undefined,
    shortages: order.shortages.map((shortage) =>
      toOrderShortage(order, shortage, viewer.isStaff),
    ),
    deliveries: deliveries.map((delivery, index) => ({
      ...toOrderDelivery(delivery, viewer.isStaff),
      changeableUntil: changeableUntil(delivery, viewer)?.toISOString(),
      nextStep: index === 0 ? nextStepOf(delivery, todo) : undefined,
    })),
    receivedBy: order.receivedBy,
    deliveryRequest: order.deliveryRequest,
    sameDayUntil: viewer.sameDayUntil?.toISOString(),
    dayCancelledByStore: actions.includes('CHOOSE_DELIVERY_DATE')
      ? order.dayCancelledByStore
      : undefined,
    feeBackAtPickupVnd: actions.includes('COLLECT_AT_STORE')
      ? feeBackAtPickup(order)
      : undefined,
    expectedCompletionDate: lastCompletionDay(
      order.rings.map(({ promisedDay }) => promisedDay),
    ),
    depositKeepableFrom: viewer.depositKeepableFrom?.toISOString(),
  };
}

/** The rings are in the store and paid: whoever comes for them can take them. */
export function isCollectable(
  order: StoredOrder,
  maxFailures: number,
  now: Date,
): boolean {
  return customerActions(todoOf(order, maxFailures), now).includes(
    'COLLECT_AT_STORE',
  );
}

/** What the store gives back when they are fetched and not delivered. */
function feeBackAtPickup(order: StoredOrder): string | undefined {
  const { fulfillmentMethod, deliveryFeeVnd } = order;
  return fulfillmentMethod === 'DELIVERY' &&
    deliveryFeeVnd > 0n &&
    isFeeOwed(order)
    ? String(deliveryFeeVnd)
    : undefined;
}

export function isPaidInFull(order: StoredOrder): boolean {
  return BigInt(amountsOf(order).remainingVnd) <= 0n;
}

export function amountsOf(order: StoredOrder): OrderAmounts {
  return orderAmounts({
    ringsVnd: order.rings.reduce((sum, { priceVnd }) => sum + priceVnd, 0n),
    deliveryFeeVnd: order.deliveryFeeVnd,
    extraFeeVnd: order.extraFeeVnd,
    depositVnd: depositOfOrder(order)?.amountVnd ?? 0n,
    paidVnd: paidOf(order),
    returnedVnd: returnedOf(order.payments),
  });
}

export function toOrderRing(
  order: StoredOrder,
  ring: StoredRing,
  { links, isStaff }: OrderViewer,
): OrderRing {
  const { design, components, look } = ring;
  return {
    ringItemId: ring.id,
    itemNo: ring.itemNo,
    status: ring.status,
    designId: design.designId,
    designType: design.designType,
    templateName: design.templateName,
    materialName: design.materialName,
    ringSizeCode: design.ringSizeCode,
    weightG: design.weightG,
    model: design.glbAssetId ? links.to(design.glbAssetId) : undefined,
    templateId: look?.templateId,
    materialId: look?.materialId,
    materialColorHex: look?.materialColorHex,
    glbScale: look?.glbScale,
    stones: components.flatMap(({ item, positionCode, quantity }) =>
      item && positionCode !== undefined
        ? [
            {
              positionCode,
              gemstoneId: item.id,
              quantity,
              sku: item.sku,
              name: item.name,
              placements: look?.stones
                .find((stone) => stone.positionCode === positionCode)
                ?.placements.map(toWirePlacement),
            },
          ]
        : [],
    ),
    engravings: ring.engravings.map((item) => toEngraving(item, look, links)),
    priceVnd: String(ring.priceVnd),
    priceLines: [...ring.priceLines],
    quoteId: ring.quoteId,
    serialNo: ring.serialNo,
    expectedCompletionDate: ring.promisedDay,
    warrantyExpiresAt: ring.warrantyExpiresAt?.toISOString(),
    memoryState: ring.memoryState,
    ...(isStaff && {
      waitingForStock: order.status === 'PROCESSING' && isMissingStock(ring),
      components: components.map((part) => ({
        componentId: part.id,
        componentType: part.componentType,
        sku: part.item?.sku,
        name: part.item?.name,
        positionCode: part.positionCode,
        quantity: part.quantity,
        quantityHeld: heldOf(part),
        allocations: part.allocations.map((item) => ({ ...item })),
      })),
    }),
  };
}

function reworkOf(
  { id }: StoredRing,
  notes: readonly ReworkNote[],
): OrderRingRework | undefined {
  const last = notes.find(({ ringItemIds }) => ringItemIds.includes(id));
  return (
    last && {
      reason: last.isLost ? 'LOST' : 'REFUSED',
      note: last.note,
      decidedAt: last.decidedAt.toISOString(),
    }
  );
}

export function toOrderPayment(
  payment: StoredPayment,
  isStaff = false,
): OrderPayment {
  return {
    paymentId: payment.id,
    paymentType: payment.type,
    amountVnd: String(payment.amountVnd),
    status: payment.status,
    requestCode: payment.requestCode,
    transactionCode: isStaff ? payment.transactionCode : undefined,
    expiresAt: payment.expiresAt?.toISOString(),
    paidAt: payment.paidAt?.toISOString(),
    createdAt: payment.createdAt.toISOString(),
  };
}

function toOrderShortage(
  { status }: StoredOrder,
  shortage: StoredOrder['shortages'][number],
  isStaff: boolean,
): OrderShortage {
  return {
    shortageId: shortage.id,
    ringItemId: shortage.ringItemId,
    itemNo: shortage.itemNo,
    kind: shortage.kind,
    name: shortage.name,
    positionCode: shortage.positionCode,
    expectedAt: shortage.expectedAt,
    unavailable: shortage.isUnavailable,
    managerNote: shortage.note,
    customerChoice: shortage.choice,
    // Of a ring that is made again nothing is chosen: it stays as it was.
    choices:
      status === 'COMPLETED'
        ? []
        : choicesFor(shortage, shortage.hasSubstitute),
    createdAt: shortage.createdAt.toISOString(),
    missingQuantity: isStaff ? shortage.missingQuantity : undefined,
  };
}

function toOrderDelivery(
  delivery: StoredDelivery,
  isStaff: boolean,
): OrderDelivery {
  const { announcedAt } = delivery;
  const arrival = announcedAt && arrivalWindow(announcedAt);
  return {
    deliveryId: delivery.id,
    deliveryDate: delivery.deliveryDate,
    shift: delivery.shift,
    status: delivery.status,
    holdExpiresAt: delivery.holdExpiresAt?.toISOString(),
    estimatedFrom: arrival?.from.toISOString(),
    estimatedTo: arrival?.to.toISOString(),
    deliveredAt: delivery.deliveredAt?.toISOString(),
    failureReason: delivery.failureReason,
    ...settledTimes(delivery.returnedAt, delivery.isLost),
    tripId: isStaff ? delivery.trip?.id : undefined,
    tripCode: isStaff ? delivery.trip?.code : undefined,
  };
}

/** The same rule as for picking a day (FUL-06). */
function changeableUntil(
  { status, trip, deliveryDate }: StoredDelivery,
  { cutoffTime, now }: OrderDetailViewer,
): Date | undefined {
  if (status !== 'BOOKED' || trip || !cutoffTime) return undefined;
  const until = cutoffOf(deliveryDate, cutoffTime);
  return now < until ? until : undefined;
}

/** Of the last delivery. */
function nextStepOf(
  { status, returnedAt }: StoredDelivery,
  order: OrderTodo,
): DeliveryNextStep | undefined {
  if (status !== 'FAILED' && status !== 'REJECTED') return undefined;
  switch (order.status) {
    case 'DELIVERY_FAILED':
      return returnedAt ? 'STORE_DECIDES' : 'WAIT_FOR_RETURN';
    case 'PROCESSING':
      return 'REWORK';
    case 'READY_FOR_FULFILLMENT':
      if (!returnedAt) return 'WAIT_FOR_RETURN';
      return order.isStoreOnly ? 'COLLECT_AT_STORE' : 'CHOOSE_DATE';
    default:
      return undefined;
  }
}

function toEngraving(
  engraving: StoredEngraving,
  look: RingLook | undefined,
  links: AssetLinks,
): OrderEngraving {
  const { artworkAssetId, zoneCode } = engraving;
  const placement = look?.engravings.find(
    (designed) => designed.zoneCode === zoneCode,
  )?.placement;
  return {
    engravingId: engraving.id,
    engravingType: engraving.engravingType,
    zoneCode,
    status: engraving.status,
    text: engraving.text,
    font: engraving.font,
    heightMm: engraving.heightMm,
    style: engraving.style,
    segmentStartMs: engraving.segmentStartMs,
    sourceName: engraving.sourceName,
    needsStoreVisit: needsStoreVisit(engraving),
    artwork: artworkAssetId ? links.to(artworkAssetId) : undefined,
    confirmedAt: engraving.confirmedAt?.toISOString(),
    placement: placement && toWireEngravingPlacement(placement),
  };
}

function todoOf(order: StoredOrder, maxFailures: number): OrderTodo {
  const delivery = deliveryProgress(order.deliveries);
  return {
    status: order.status,
    depositExpiresAt: depositOfOrder(order)?.expiresAt,
    waitsForFingerprint: order.rings.some(({ engravings }) =>
      engravings.some(needsStoreVisit),
    ),
    hasEngravingToConfirm: order.rings.some(canConfirm),
    hasShortageToDecide: order.shortages.some(
      (item) => isAnswered(item) && !item.choice,
    ),
    fulfillmentMethod: order.fulfillmentMethod,
    isPaid: isPaidInFull(order),
    delivery,
    isStoreOnly: isStoreOnly(delivery, maxFailures),
    isFetchable: isFetchable(order),
  };
}

/** Once for the ring, so not while a print of it is missing. */
function canConfirm({ engravings }: StoredRing): boolean {
  return (
    !engravings.some(needsStoreVisit) &&
    engravings.some(({ status }) => status !== 'CONFIRMED')
  );
}
