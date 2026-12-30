import type {
  CustomerAction,
  FulfillmentMethod,
  OrderStatus,
} from '@app/contracts';
import type { DeliveryProgress } from './delivery-progress';

export interface OrderTodo {
  readonly status: OrderStatus;
  /** Of the open deposit. */
  readonly depositExpiresAt?: Date;
  readonly waitsForFingerprint: boolean;
  readonly hasEngravingToConfirm: boolean;
  readonly hasShortageToDecide: boolean;
  readonly fulfillmentMethod: FulfillmentMethod;
  /** Nothing is left to pay. */
  readonly isPaid: boolean;
  readonly delivery: DeliveryProgress;
  /** See `isStoreOnly`. */
  readonly isStoreOnly: boolean;
  /** See `isFetchable`. */
  readonly isFetchable: boolean;
}

export function customerActions(order: OrderTodo, now: Date): CustomerAction[] {
  switch (order.status) {
    case 'PENDING_DEPOSIT': {
      const { depositExpiresAt } = order;
      return depositExpiresAt && depositExpiresAt > now ? ['PAY_DEPOSIT'] : [];
    }
    case 'PROCESSING':
      return processingActions(order);
    case 'READY_FOR_FULFILLMENT':
      return readyActions(order, now);
    default:
      return [];
  }
}

function processingActions(order: OrderTodo): CustomerAction[] {
  const actions: CustomerAction[] = [];
  if (order.waitsForFingerprint) actions.push('GIVE_FINGERPRINT');
  if (order.hasEngravingToConfirm) actions.push('CONFIRM_ENGRAVING');
  if (order.hasShortageToDecide) actions.push('DECIDE_SHORTAGE');
  return actions;
}

function readyActions(
  { fulfillmentMethod, isPaid, delivery, isStoreOnly, isFetchable }: OrderTodo,
  now: Date,
): CustomerAction[] {
  const { isUnderWay, hasProposal, failedParcel, holdExpiresAt } = delivery;
  const isPickup = fulfillmentMethod === 'STORE_PICKUP';
  const isCollected = isPickup || isStoreOnly;
  const isInStore = !isUnderWay && failedParcel !== 'AWAY';
  const canPay = isPickup || (holdExpiresAt && holdExpiresAt > now);
  const actions: CustomerAction[] = [];
  if (isInStore && !isCollected) actions.push('CHOOSE_DELIVERY_DATE');
  if (hasProposal) actions.push('ANSWER_DELIVERY_PROPOSAL');
  if (!isPaid && canPay) actions.push('PAY_BALANCE');
  if (isInStore && isPaid && (isCollected || isFetchable)) {
    actions.push('COLLECT_AT_STORE');
  }
  return actions;
}
