import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** HMAC QR token: the same scheme as the pickup session, over the fields of the session. */
export function issueQrToken(secret: string, fields: unknown[]): string {
  return createHmac('sha256', secret)
    .update(JSON.stringify(fields))
    .digest('base64url');
}

export function hashQrToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function matchesQrToken(token: string, hash: string): boolean {
  const stored = Buffer.from(hash, 'hex');
  const actual = Buffer.from(hashQrToken(token), 'hex');
  return stored.length === actual.length && timingSafeEqual(stored, actual);
}
