/** Only with an offset: PayOS also sends times without one and does not say which zone they are in. */
export function readMoment(value: unknown): Date | undefined {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value)
  ) {
    return undefined;
  }
  const moment = new Date(value.replace(' ', 'T'));
  return Number.isNaN(moment.getTime()) ? undefined : moment;
}

export function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
