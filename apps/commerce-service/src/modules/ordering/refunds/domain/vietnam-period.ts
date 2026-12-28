const DAY_MS = 24 * 60 * 60 * 1000;

/** From the first moment of a day in Vietnam to the first one after another. */
export interface Period {
  readonly from?: Date;
  /** Not included. */
  readonly until?: Date;
}

/** Undefined: not days, or the wrong way round. */
export function vietnamPeriod(from?: string, to?: string): Period | undefined {
  const first = from ? startOf(from) : undefined;
  const last = to ? startOf(to) : undefined;
  if ((from && !first) || (to && !last)) return undefined;
  if (first && last && first > last) return undefined;
  return { from: first, until: last && new Date(last.getTime() + DAY_MS) };
}

function startOf(day: string): Date | undefined {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return undefined;
  // `new Date` takes 30 February for the first days of March.
  const isDay = new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day) ?? false;
  return isDay ? new Date(`${day}T00:00:00+07:00`) : undefined;
}
