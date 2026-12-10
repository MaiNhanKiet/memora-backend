import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/**
 * FE review 2026-12-10 item 10: a trusted server (the Customer Web Next.js server) calls the
 * Gateway on behalf of browsers, so every customer shares the server's IP and its rate limits.
 * The server may forward the browser IP in signed headers; the Gateway trusts it only when the
 * HMAC (shared secret TRUSTED_CLIENT_IP_SECRET) matches and the timestamp is fresh. Anything
 * else is ignored and the connection IP (`req.ip`, after `trust proxy`) is used as before.
 *
 *   x-memora-client-ip:     browser IP (IPv4 or IPv6)
 *   x-memora-client-ip-ts:  Unix time in seconds when the server signed
 *   x-memora-client-ip-sig: hex HMAC-SHA256(secret, `${ip}.${ts}`)
 */
export const TRUSTED_CLIENT_IP_HEADER = 'x-memora-client-ip';
export const TRUSTED_CLIENT_IP_TS_HEADER = 'x-memora-client-ip-ts';
export const TRUSTED_CLIENT_IP_SIG_HEADER = 'x-memora-client-ip-sig';

/** Largest accepted difference between the signed timestamp and the Gateway clock. */
export const TRUSTED_CLIENT_IP_MAX_SKEW_SECONDS = 300;

const HEX_SHA256 = /^[0-9a-f]{64}$/i;
const UNIX_SECONDS = /^\d{1,12}$/;

/** Property the middleware sets on the Express request when the signed IP is valid. */
export const TRUSTED_CLIENT_IP_PROPERTY = 'memoraTrustedClientIp';

type HeaderBag = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined;
}

export function signTrustedClientIp(
  secret: string,
  ip: string,
  timestampSeconds: number,
): string {
  return createHmac('sha256', secret)
    .update(`${ip}.${timestampSeconds}`)
    .digest('hex');
}

/** The forwarded browser IP when the signature and timestamp are valid, otherwise undefined. */
export function verifyTrustedClientIp(
  headers: HeaderBag,
  secret: string | undefined,
  nowMs: number = Date.now(),
): string | undefined {
  if (!secret) return undefined;
  const ip = single(headers[TRUSTED_CLIENT_IP_HEADER]);
  const ts = single(headers[TRUSTED_CLIENT_IP_TS_HEADER]);
  const sig = single(headers[TRUSTED_CLIENT_IP_SIG_HEADER]);
  if (!ip || !ts || !sig) return undefined;
  if (isIP(ip) === 0 || !UNIX_SECONDS.test(ts) || !HEX_SHA256.test(sig))
    return undefined;
  const timestamp = Number(ts);
  if (Math.abs(nowMs / 1000 - timestamp) > TRUSTED_CLIENT_IP_MAX_SKEW_SECONDS)
    return undefined;
  const expected = Buffer.from(
    signTrustedClientIp(secret, ip, timestamp),
    'hex',
  );
  const given = Buffer.from(sig.toLowerCase(), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return undefined;
  return ip;
}

interface RequestLike {
  headers: HeaderBag;
  ip?: string;
  [TRUSTED_CLIENT_IP_PROPERTY]?: string;
}

/** Express middleware: records the verified browser IP on the request (never throws). */
export function createTrustedClientIpMiddleware(secret: string | undefined) {
  return (req: RequestLike, _res: unknown, next: () => void): void => {
    const ip = verifyTrustedClientIp(req.headers, secret);
    if (ip !== undefined) req[TRUSTED_CLIENT_IP_PROPERTY] = ip;
    next();
  };
}

/** Client IP for rate limits, audit and guest sessions: the verified forwarded IP, else `req.ip`. */
export function clientIpOf(req: unknown): string | undefined {
  if (typeof req !== 'object' || req === null) return undefined;
  const record = req as Record<string, unknown>;
  const trusted = record[TRUSTED_CLIENT_IP_PROPERTY];
  if (typeof trusted === 'string' && trusted.length > 0) return trusted;
  const ip = record.ip;
  return typeof ip === 'string' && ip.length > 0 ? ip : undefined;
}
