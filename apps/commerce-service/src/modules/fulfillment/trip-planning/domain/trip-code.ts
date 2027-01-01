import type { TripShift } from '@app/contracts';

const LETTERS: Readonly<Record<TripShift, string>> = {
  MORNING: 'S',
  AFTERNOON: 'C',
};

/** `TRIP-311226-S1`: S is the morning, C the afternoon. `date`: `YYYY-MM-DD` */
export function tripCode(date: string, shift: TripShift, no: number): string {
  const [year, month, day] = date.split('-');
  return `TRIP-${day}${month}${year.slice(2)}-${LETTERS[shift]}${no}`;
}

/** The number at the end, 0 for a code of another form. */
export function tripNoOf(code: string): number {
  return Number(/^TRIP-\d{6}-[SC](\d+)$/.exec(code)?.[1] ?? 0);
}
