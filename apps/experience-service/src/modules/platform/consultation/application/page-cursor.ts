import { BadRequestException } from '@nestjs/common';
import type { PageCursor } from './consultation.ports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

export function encodeCursor(cursor: PageCursor): string {
  return Buffer.from(
    JSON.stringify({ t: cursor.at.toISOString(), i: cursor.id }),
  ).toString('base64url');
}

/** Cursors are opaque to clients; a malformed one is a caller error. */
export function decodeCursor(raw: string | undefined): PageCursor | null {
  if (raw === undefined || raw === '') {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    );
    if (typeof parsed === 'object' && parsed !== null) {
      const { t, i } = parsed as Record<string, unknown>;
      if (typeof t === 'string' && typeof i === 'string') {
        const at = new Date(t);
        if (!Number.isNaN(at.getTime()) && UUID.test(i)) {
          return { at, id: i };
        }
      }
    }
  } catch {
    // fall through to the error below
  }
  throw new BadRequestException('Cursor is invalid');
}

export function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined || limit === 0) {
    return DEFAULT_PAGE_LIMIT;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    throw new BadRequestException('Limit must be between 1 and 100');
  }
  return limit;
}
