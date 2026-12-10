/**
 * B4/B5 (Leader decisions 2026-12-09): which home deliveries are already booked on a date, so a
 * new business holiday on that date can be reported to the Manager. Fulfillment owns the bookings;
 * another domain reads them only through this port, exported by ScheduledDeliveriesModule.
 */
export const SCHEDULED_DELIVERIES = Symbol('SCHEDULED_DELIVERIES');

export interface ScheduledDeliveries {
  /** Order ids with a SCHEDULED home-delivery appointment on `date` (`YYYY-MM-DD`), oldest booking first. */
  orderIdsOn(date: string): Promise<string[]>;
  /** B7: order ids with a SCHEDULED Store-pickup appointment on `date`, oldest booking first. */
  pickupOrderIdsOn(date: string): Promise<string[]>;
}
