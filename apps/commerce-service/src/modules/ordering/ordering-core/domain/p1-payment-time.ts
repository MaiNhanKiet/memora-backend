export type P1PaymentTiming = 'ON_TIME' | 'LATE' | 'UNVERIFIED';

export function p1DeadlineFrom(start: Date): Date {
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}

export function readP1PaymentTiming(
  metadata: unknown,
): P1PaymentTiming | undefined {
  if (!metadata || typeof metadata !== 'object' || !('p1Timing' in metadata))
    return undefined;
  const timing = metadata.p1Timing;
  if (timing === 'ON_TIME' || timing === 'LATE' || timing === 'UNVERIFIED')
    return timing;
  return undefined;
}

export function readPayosTransactionTime(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  // Only explicit offsets are actionable until payOS confirms the timezone of
  // its offset-free format. Never infer it from the worker's environment.
  const parts =
    /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.exec(
      value,
    );
  if (!parts) return undefined;
  const [, date, time, fraction = '', offset] = parts;
  const utcTime = new Date(`${date}T${time}Z`);
  if (
    !Number.isFinite(utcTime.getTime()) ||
    utcTime.toISOString().slice(0, 19) !== `${date}T${time}`
  ) {
    return undefined;
  }
  const paidAt = new Date(`${date}T${time}${fraction}${offset}`);
  return Number.isFinite(paidAt.getTime()) ? paidAt : undefined;
}
