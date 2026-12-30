import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type { MemorySlot } from '@app/contracts';

/**
 * `memories.content`: slot key to a text or the id of a file. It is stored the way the template was when it
 * was typed, so a value is only used when it fits the slot of today.
 */
export type StoredContent = Readonly<Record<string, unknown>>;

/** What a slot shows. An id is never shown as a text, and a text is never read as an id. */
export function valueOf(
  slot: MemorySlot,
  content: StoredContent,
): string | undefined {
  const value = Object.hasOwn(content, slot.key)
    ? content[slot.key]
    : undefined;
  if (typeof value !== 'string') return undefined;
  return isUUID(value) === (slot.type !== 'TEXT') ? value : undefined;
}

/** Every file of a memory, also of a slot that is not shown any more. */
export function fileIdsOf(content: StoredContent): string[] {
  const values = Object.values(content).filter(
    (value): value is string => typeof value === 'string' && isUUID(value),
  );
  return [...new Set(values)];
}

/** Another template: what is in a slot with the same key and type stays. */
export function moveContent(
  content: StoredContent,
  from: readonly MemorySlot[],
  to: readonly MemorySlot[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const slot of to) {
    const isKnown = from.some(
      ({ key, type }) => key === slot.key && type === slot.type,
    );
    const value = isKnown ? valueOf(slot, content) : undefined;
    if (value !== undefined) kept[slot.key] = value;
  }
  return kept;
}

/** Nothing is new or different: things were only taken out. */
export function onlyRemoves(
  before: StoredContent,
  after: Readonly<Record<string, string>>,
): boolean {
  return Object.entries(after).every(
    ([key, value]) => Object.hasOwn(before, key) && before[key] === value,
  );
}

/** Changes with the template and with the content, and with nothing else. */
export function revisionOf(
  templateId: string | undefined,
  content: StoredContent,
): string {
  const entries = Object.entries(content).sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash('sha256')
    .update(JSON.stringify([templateId ?? null, entries]))
    .digest('hex')
    .slice(0, 32);
}
