import { createHmac, timingSafeEqual } from 'node:crypto';

/** HMAC-SHA256 over `key=value` pairs sorted by key, as PayOS documents it. */
export function payosSignature(
  data: Readonly<Record<string, unknown>>,
  checksumKey: string,
): string {
  const text = Object.keys(data)
    .sort()
    .map((key) => `${key}=${valueOf(data[key])}`)
    .join('&');
  return createHmac('sha256', checksumKey).update(text).digest('hex');
}

export function isPayosSignature(
  data: Readonly<Record<string, unknown>>,
  checksumKey: string,
  signature: string,
): boolean {
  const expected = Buffer.from(payosSignature(data, checksumKey));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function valueOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value === 'null' || value === 'undefined') return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}
