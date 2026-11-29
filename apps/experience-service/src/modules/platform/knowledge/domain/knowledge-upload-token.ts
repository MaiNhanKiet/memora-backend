import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * D-AI-06. `uploadId` is a signed token, not a table row: the pending upload is carried by
 * `base64url(payload).base64url(HMAC-SHA256)`. Signing is local and stateless.
 */
export interface KnowledgeUploadClaims {
  readonly objectKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly uploaderUserId: string;
  /** Expiry as epoch seconds. */
  readonly expiresAt: number;
}

const VERSION = 1;

export function signKnowledgeUploadToken(
  claims: KnowledgeUploadClaims,
  secret: string,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      v: VERSION,
      k: claims.objectKey,
      c: claims.contentType,
      s: claims.sizeBytes,
      u: claims.uploaderUserId,
      e: claims.expiresAt,
    }),
    'utf8',
  ).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/**
 * Returns the claims, or undefined for a malformed, tampered or expired token. The signature
 * is compared in constant time before the payload is parsed. The caller checks the uploader.
 */
export function verifyKnowledgeUploadToken(
  token: string,
  secret: string,
  nowSeconds: number,
): KnowledgeUploadClaims | undefined {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return undefined;
  }
  const [payload, signature] = parts;
  if (payload === undefined || signature === undefined) {
    return undefined;
  }
  const expected = Buffer.from(sign(payload, secret), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  if (
    expected.byteLength !== actual.byteLength ||
    !timingSafeEqual(expected, actual)
  ) {
    return undefined;
  }
  const claims = parseClaims(payload);
  if (claims === undefined || claims.expiresAt <= nowSeconds) {
    return undefined;
  }
  return claims;
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(payload, 'utf8')
    .digest('base64url');
}

function parseClaims(payload: string): KnowledgeUploadClaims | undefined {
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const record = data as Record<string, unknown>;
  if (
    record.v !== VERSION ||
    typeof record.k !== 'string' ||
    typeof record.c !== 'string' ||
    typeof record.s !== 'number' ||
    typeof record.u !== 'string' ||
    typeof record.e !== 'number'
  ) {
    return undefined;
  }
  return {
    objectKey: record.k,
    contentType: record.c,
    sizeBytes: record.s,
    uploaderUserId: record.u,
    expiresAt: record.e,
  };
}
