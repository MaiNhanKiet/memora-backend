/**
 * G09.3b / 04b (decision 10/12/2026): the customer answers the D-1 delivery window until 20:00
 * Asia/Ho_Chi_Minh on the day before the delivery date, and a delivery trip may be published only
 * from that moment. Both checks use this one function so they can never drift. Pure: no Nest,
 * Prisma or gRPC.
 */
const DAY_MS = 86_400_000;

/** Last moment (exclusive) to answer the D-1 window of a delivery on `deliveryDate` (YYYY-MM-DD). */
export function windowResponseDeadline(deliveryDate: string): Date {
  return new Date(Date.parse(deliveryDate + 'T20:00:00+07:00') - DAY_MS);
}

/** The customer can still answer the D-1 window at `now`. */
export function isWindowResponseOpen(deliveryDate: string, now: Date): boolean {
  return now < windowResponseDeadline(deliveryDate);
}
