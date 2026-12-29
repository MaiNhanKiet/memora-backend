import type {
  OrderAmounts,
  OrderDelivery,
  OrderDetail,
  OrderEngraving,
  OrderPayment,
  OrderRing,
  OrderShortage,
} from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { customerActions, type OrderTodo } from '../domain/customer-actions';
import { deliveryProgress, isStoreOnly } from '../domain/delivery-progress';
import { orderAmounts } from '../domain/order-amounts';
import {
  choicesFor,
  isAnswered,
  type StoredShortage,
} from '../domain/shortage';
import {
  depositOfOrder,
  heldOf,
  isMissingStock,
  needsStoreVisit,
  paidOf,
  type StoredDelivery,
  type StoredEngraving,
  type StoredOrder,
  type StoredPayment,
  type StoredRing,
} from '../domain/stored-order';

/** The customer hears of half an hour (section 4.1 of the Fulfillment document). */
const ARRIVAL_MARGIN_MS = 15 * 60_000;

export interface OrderViewer {
  readonly links: AssetLinks;
  readonly now: Date;
  /** Staff also see the customer, the stock and the codes of the bank. */
  readonly isStaff: boolean;
}

export interface OrderDetailViewer extends OrderViewer {
  /** See `failureLimit`. */
  readonly maxFailures: number;
}

export function toOrderDetail(
  order: StoredOrder,
  viewer: OrderDetailViewer,
): OrderDetail {
  const { customer } = order;
  return {
    orderId: order.id,
    orderCode: order.orderCode,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    deliveryAddress: order.address && { ...order.address },
    amounts: amountsOf(order),
    rings: order.rings.map((ring) => toOrderRing(order, ring, viewer)),
    payments: order.payments.map((payment) =>
      toOrderPayment(payment, viewer.isStaff),
    ),
    customerActions: customerActions(
      todoOf(order, viewer.maxFailures),
      viewer.now,
    ),
    cancelReason: order.cancelReason,
    createdAt: order.createdAt.toISOString(),
    completedAt: order.completedAt?.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    customer: viewer.isStaff ? { ...customer } : undefined,
    shortages: order.shortages.map((shortage) =>
      toOrderShortage(shortage, viewer.isStaff),
    ),
    deliveries: order.deliveries.map(toOrderDelivery),
  };
}

export function amountsOf(order: StoredOrder): OrderAmounts {
  return orderAmounts({
    ringsVnd: order.rings.reduce((sum, { priceVnd }) => sum + priceVnd, 0n),
    deliveryFeeVnd: order.deliveryFeeVnd,
    extraFeeVnd: order.extraFeeVnd,
    depositVnd: depositOfOrder(order)?.amountVnd ?? 0n,
    paidVnd: paidOf(order),
  });
}

export function toOrderRing(
  order: StoredOrder,
  ring: StoredRing,
  { links, isStaff }: OrderViewer,
): OrderRing {
  const { design, components } = ring;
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
    stones: components.flatMap(({ item, positionCode, quantity }) =>
      item && positionCode !== undefined
        ? [
            {
              positionCode,
              gemstoneId: item.id,
              quantity,
              sku: item.sku,
              name: item.name,
            },
          ]
        : [],
    ),
    engravings: ring.engravings.map((item) => toEngraving(item, links)),
    priceVnd: String(ring.priceVnd),
    priceLines: [...ring.priceLines],
    quoteId: ring.quoteId,
    serialNo: ring.serialNo,
    expectedCompletionDate: ring.promisedDay,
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
  shortage: StoredShortage,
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
    choices: choicesFor(shortage),
    createdAt: shortage.createdAt.toISOString(),
    missingQuantity: isStaff ? shortage.missingQuantity : undefined,
  };
}

function toOrderDelivery(delivery: StoredDelivery): OrderDelivery {
  const { announcedAt } = delivery;
  const around = (marginMs: number) =>
    announcedAt && new Date(announcedAt.getTime() + marginMs).toISOString();
  return {
    deliveryId: delivery.id,
    deliveryDate: delivery.deliveryDate,
    shift: delivery.shift,
    status: delivery.status,
    holdExpiresAt: delivery.holdExpiresAt?.toISOString(),
    estimatedFrom: around(-ARRIVAL_MARGIN_MS),
    estimatedTo: around(ARRIVAL_MARGIN_MS),
    deliveredAt: delivery.deliveredAt?.toISOString(),
    failureReason: delivery.failureReason,
    returnedAt: delivery.returnedAt?.toISOString(),
  };
}

function toEngraving(
  engraving: StoredEngraving,
  links: AssetLinks,
): OrderEngraving {
  const { artworkAssetId } = engraving;
  return {
    engravingId: engraving.id,
    engravingType: engraving.engravingType,
    zoneCode: engraving.zoneCode,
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
    isPaid: BigInt(amountsOf(order).remainingVnd) <= 0n,
    delivery,
    isStoreOnly: isStoreOnly(delivery, maxFailures),
  };
}

/** Once for the ring, so not while a print of it is missing. */
function canConfirm({ engravings }: StoredRing): boolean {
  return (
    !engravings.some(needsStoreVisit) &&
    engravings.some(({ status }) => status !== 'CONFIRMED')
  );
}
