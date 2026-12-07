import { BadRequestException, ConflictException } from '@nestjs/common';

export const REQUEST_ID_IN_USE = 'REQUEST_ID_IN_USE';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns the lower-cased request id, or undefined when the client sent none. */
export function parseRequestId(value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!UUID_REGEX.test(value)) {
    throw new BadRequestException('requestId must be a UUID');
  }
  return value.toLowerCase();
}

export function requestIdInUse(): ConflictException {
  return new ConflictException(REQUEST_ID_IN_USE);
}

/** JSON.stringify with sorted object keys, so equal payloads compare equal. */
export function stableJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}
