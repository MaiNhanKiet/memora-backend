/**
 * Opaque inbox cursor: the (created_at, id) of the last item of a page, newest first.
 * created_at is stored at millisecond precision (migration 20261210160000), so a JavaScript
 * Date round-trips exactly.
 */
export interface InboxCursor {
  readonly createdAt: Date;
  readonly id: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CURSOR_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

export function encodeInboxCursor(cursor: InboxCursor): string {
  return Buffer.from(
    `${cursor.createdAt.getTime()}.${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

/** Undefined for a malformed cursor. */
export function decodeInboxCursor(value: string): InboxCursor | undefined {
  if (!CURSOR_PATTERN.test(value)) {
    return undefined;
  }
  const decoded = Buffer.from(value, 'base64url').toString('utf8');
  const separator = decoded.indexOf('.');
  if (separator <= 0) {
    return undefined;
  }
  const millis = decoded.slice(0, separator);
  const id = decoded.slice(separator + 1);
  if (!/^\d{1,15}$/.test(millis) || !UUID_PATTERN.test(id)) {
    return undefined;
  }
  const createdAt = new Date(Number(millis));
  return Number.isNaN(createdAt.getTime()) ? undefined : { createdAt, id };
}
