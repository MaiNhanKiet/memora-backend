import { randomUUID } from 'node:crypto';

export const KEEP_SECONDS = 7 * 24 * 60 * 60;

/** Every write gets another `rev`, so a write can be refused when the value was changed since. */
export function withNewRev<T extends object>(value: T): T & { rev: string } {
  return { ...value, rev: randomUUID() };
}

export function readJson<T>(raw: string | null): T | undefined {
  return raw === null ? undefined : (JSON.parse(raw) as T);
}
