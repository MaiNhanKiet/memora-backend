import type { OrderTimelineCode } from '@app/contracts';
import {
  depositOfOrder,
  type StoredOrder,
} from '../../shared/domain/stored-order';

export interface TimelineStep {
  readonly code: OrderTimelineCode;
  readonly at: Date;
}

/** What of the audit log the customer sees, too. */
const SHOWN: ReadonlyMap<string, OrderTimelineCode> = new Map([
  ['ORDER_FULFILLMENT_CHANGED', 'FULFILLMENT_CHANGED'],
  ['ORDER_CANCELLED', 'ORDER_CANCELLED'],
  ['ORDER_DEPOSIT_EXPIRED', 'ORDER_CANCELLED'],
]);

/** Oldest first. */
export function orderTimeline(
  order: Pick<StoredOrder, 'createdAt' | 'completedAt' | 'payments'>,
  events: readonly { readonly action: string; readonly at: Date }[],
  deliverySteps: readonly TimelineStep[],
): TimelineStep[] {
  const entries: TimelineStep[] = [
    { code: 'ORDER_PLACED', at: order.createdAt },
  ];
  const { paidAt } = depositOfOrder(order) ?? {};
  if (paidAt) entries.push({ code: 'DEPOSIT_PAID', at: paidAt });
  for (const { type, status, paidAt: at } of order.payments) {
    if (type === 'BALANCE' && status === 'SUCCEEDED' && at) {
      entries.push({ code: 'BALANCE_PAID', at });
    }
  }
  entries.push(...deliverySteps);
  for (const { action, at } of events) {
    const code = SHOWN.get(action);
    if (code) entries.push({ code, at });
  }
  if (order.completedAt) {
    entries.push({ code: 'ORDER_COMPLETED', at: order.completedAt });
  }
  return entries.sort((a, b) => a.at.getTime() - b.at.getTime());
}
