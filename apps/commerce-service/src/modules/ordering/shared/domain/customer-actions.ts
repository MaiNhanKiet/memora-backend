import type { CustomerAction, OrderStatus } from '@app/contracts';

export interface OrderTodo {
  readonly status: OrderStatus;
  /** Of the open deposit. */
  readonly depositExpiresAt?: Date;
  readonly waitsForFingerprint: boolean;
  readonly hasEngravingToConfirm: boolean;
  readonly hasShortageToDecide: boolean;
}

export function customerActions(order: OrderTodo, now: Date): CustomerAction[] {
  if (order.status === 'PENDING_DEPOSIT') {
    const { depositExpiresAt } = order;
    return depositExpiresAt && depositExpiresAt > now ? ['PAY_DEPOSIT'] : [];
  }
  if (order.status !== 'PROCESSING') return [];
  const actions: CustomerAction[] = [];
  if (order.waitsForFingerprint) actions.push('GIVE_FINGERPRINT');
  if (order.hasEngravingToConfirm) actions.push('CONFIRM_ENGRAVING');
  if (order.hasShortageToDecide) actions.push('DECIDE_SHORTAGE');
  return actions;
}
