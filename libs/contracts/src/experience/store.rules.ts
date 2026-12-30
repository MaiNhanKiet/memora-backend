/**
 * When the store is open, Vietnam time. The deadlines of claims and repairs count the same days and end at
 * `CLOSES_AT`. The days it is closed besides are the setting `store_holidays`.
 */
export const STORE_HOURS = {
  /** 1 is Monday, 7 is Sunday. */
  WEEKDAYS: [1, 2, 3, 4, 5, 6],
  OPENS_AT: '09:00',
  CLOSES_AT: '21:00',
} as const satisfies {
  readonly WEEKDAYS: readonly number[];
  readonly OPENS_AT: string;
  readonly CLOSES_AT: string;
};

export function isStoreWeekday(weekday: number): boolean {
  return (STORE_HOURS.WEEKDAYS as readonly number[]).includes(weekday);
}
