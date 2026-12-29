const MOVED_MS = 30 * 60_000;

/** When the shipper comes to a customer. */
export interface Arrival {
  readonly deliveryId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly arrivesAt: Date;
}

export interface ToldTime extends Arrival {
  readonly kind: 'FIRST' | 'MOVED';
}

/**
 * Whether a customer hears of an arrival time, and how. `told`: what they heard last. Less than half an
 * hour is not worth a notice.
 */
export function timeNotice(
  arrivesAt: Date,
  told: Date | undefined,
): 'FIRST' | 'MOVED' | undefined {
  if (!told) return 'FIRST';
  const movedMs = Math.abs(arrivesAt.getTime() - told.getTime());
  return movedMs >= MOVED_MS ? 'MOVED' : undefined;
}

/** How far a trip is behind; 0 while it is not worth a notice. Never ahead: nobody is told to be early. */
export function delayMs(now: Date, planned: Date): number {
  const lateMs = now.getTime() - planned.getTime();
  return lateMs >= MOVED_MS ? lateMs : 0;
}
