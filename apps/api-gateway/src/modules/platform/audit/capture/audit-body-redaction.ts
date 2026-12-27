import { PLATFORM_AUDIT_LIMITS } from '@app/contracts';

/**
 * Body keys replaced by `[REDACTED]` at any depth (plan B1, APPROVED). Matching ignores case,
 * `_` and `-`, so `access_token` and `Access-Token` match `accessToken`.
 */
export const AUDIT_REDACTED_BODY_KEYS: readonly string[] = [
  'password',
  'newPassword',
  'currentPassword',
  'confirmPassword',
  'pin',
  'newPin',
  'otp',
  'otpCode',
  'token',
  'accessToken',
  'refreshToken',
  'firebaseIdToken',
  'invitationToken',
  'unlockToken',
  'secret',
  'authorization',
  'accountNumber',
  'bankAccountNumber',
  'cardNumber',
  'signature',
  'checksum',
];

export const REDACTED = '[REDACTED]';
const MAX_DEPTH = 32;
const TRUNCATED_PREVIEW_BYTES =
  PLATFORM_AUDIT_LIMITS.CHANGE_SUMMARY_BYTES - 200;

const redactedKeys = new Set(AUDIT_REDACTED_BODY_KEYS.map(normalizeKey));

function normalizeKey(key: string): string {
  return key.replace(/[_-]/g, '').toLowerCase();
}

export function isRedactedBodyKey(key: string): boolean {
  return redactedKeys.has(normalizeKey(key));
}

/** JSON-safe copy of `value` with every sensitive key replaced, at any depth. */
export function redactBody(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value)) return `[BINARY ${value.byteLength} bytes]`;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value !== 'object') return null;
  if (depth >= MAX_DEPTH) return '[MAX_DEPTH]';
  if (Array.isArray(value)) {
    return value.map((item: unknown) => redactBody(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    result[key] = isRedactedBodyKey(key)
      ? REDACTED
      : redactBody(entry, depth + 1);
  }
  return result;
}

/** What multer attaches for one uploaded file; the bytes are never read. */
interface UploadedFileLike {
  readonly fieldname?: unknown;
  readonly originalname?: unknown;
  readonly mimetype?: unknown;
  readonly size?: unknown;
}

export interface AuditBodySource {
  readonly body?: unknown;
  readonly contentType?: string;
  readonly file?: unknown;
  readonly files?: unknown;
}

/**
 * `change_summary_json` of one request: redacted JSON body; multipart keeps field names and
 * file name, MIME type and size only; raw bytes and text bodies keep their size only. A summary
 * over 4 KB becomes `{ truncated: true, originalBytes, preview }` (preview cut to fit).
 */
export function summarizeRequestBody(
  source: AuditBodySource,
): Record<string, unknown> {
  const summary = summarize(source);
  const serialized = JSON.stringify(summary);
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes <= PLATFORM_AUDIT_LIMITS.CHANGE_SUMMARY_BYTES) return summary;
  return {
    truncated: true,
    originalBytes: bytes,
    preview: cutToBytes(serialized, TRUNCATED_PREVIEW_BYTES),
  };
}

function summarize(source: AuditBodySource): Record<string, unknown> {
  const body = source.body;
  if (isMultipart(source.contentType)) {
    const fields =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? Object.keys(body).sort()
        : [];
    return { multipart: true, fields, files: uploadedFiles(source) };
  }
  if (Buffer.isBuffer(body)) {
    return { binary: true, sizeBytes: body.byteLength };
  }
  if (typeof body === 'string') {
    return { text: true, sizeBytes: Buffer.byteLength(body, 'utf8') };
  }
  if (body === undefined || body === null) return {};
  if (Array.isArray(body)) return { items: redactBody(body) };
  if (typeof body === 'object') {
    return redactBody(body) as Record<string, unknown>;
  }
  return {};
}

function isMultipart(contentType: string | undefined): boolean {
  return (
    contentType !== undefined &&
    contentType.toLowerCase().startsWith('multipart/form-data')
  );
}

function uploadedFiles(source: AuditBodySource): Record<string, unknown>[] {
  const collected: unknown[] = [];
  if (source.file !== undefined) collected.push(source.file);
  if (Array.isArray(source.files)) {
    collected.push(...(source.files as unknown[]));
  } else if (typeof source.files === 'object' && source.files !== null) {
    for (const group of Object.values(
      source.files as Record<string, unknown>,
    )) {
      if (Array.isArray(group)) collected.push(...(group as unknown[]));
    }
  }
  return collected
    .filter(
      (file): file is UploadedFileLike =>
        typeof file === 'object' && file !== null,
    )
    .map((file) => ({
      field: typeof file.fieldname === 'string' ? file.fieldname : null,
      fileName:
        typeof file.originalname === 'string'
          ? file.originalname.slice(0, 255)
          : null,
      mimeType: typeof file.mimetype === 'string' ? file.mimetype : null,
      sizeBytes: typeof file.size === 'number' ? file.size : null,
    }));
}

function cutToBytes(text: string, maxBytes: number): string {
  let cut = text.slice(0, maxBytes);
  while (Buffer.byteLength(cut, 'utf8') > maxBytes) {
    cut = cut.slice(0, Math.max(0, cut.length - 64));
  }
  return cut;
}
