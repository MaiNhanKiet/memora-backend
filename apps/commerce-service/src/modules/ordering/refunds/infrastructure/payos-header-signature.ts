import { createHmac, timingSafeEqual } from 'node:crypto';
import { isRecord } from '@app/common';

/**
 * How PayOS signs payouts, in the header `x-signature`. Not the signature of payment links: keys are
 * sorted at every depth and both sides are URL encoded.
 */
export function payosHeaderSignature(
  data: Readonly<Record<string, unknown>>,
  checksumKey: string,
): string {
  const text = Object.entries(sorted(data) as Record<string, unknown>)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(textOf(value))}`,
    )
    .join('&');
  return createHmac('sha256', checksumKey).update(text).digest('hex');
}

export function isPayosHeaderSignature(
  data: Readonly<Record<string, unknown>>,
  checksumKey: string,
  signature: string | null,
): boolean {
  const expected = Buffer.from(payosHeaderSignature(data, checksumKey));
  const given = Buffer.from(signature ?? '');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Lists keep their order. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sorted(value[key])]),
  );
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}
