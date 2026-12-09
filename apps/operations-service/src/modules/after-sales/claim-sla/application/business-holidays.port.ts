/**
 * B4 (Leader decision 2026-12-09): the business holiday calendar (`after_sales.business_holidays`)
 * is the one list the claim SLA and home delivery scheduling both use. After-sales owns it;
 * another domain reads it only through this port, exported by BusinessHolidaysModule.
 */
export const BUSINESS_HOLIDAYS = Symbol('BUSINESS_HOLIDAYS');

export interface BusinessHolidays {
  /** `YYYY-MM-DD` of every holiday from `from` to `to` (both included), ascending. */
  listBetween(from: string, to: string): Promise<string[]>;
}
