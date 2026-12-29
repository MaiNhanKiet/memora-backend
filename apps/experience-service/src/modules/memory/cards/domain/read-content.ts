import { isUUID } from 'class-validator';
import type { ErrorReason } from '@app/common';
import {
  MEMORY_LIMITS,
  memoryTextLength,
  type MemorySlot,
  type MemorySlotInput,
} from '@app/contracts';

/** Tab and line break may stay. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export type ReadContent =
  | { readonly content: Readonly<Record<string, string>> }
  | { readonly problems: readonly ErrorReason[] };

/** What the owner typed, checked against the slots of the template. An empty text is an empty slot. */
export function readContent(
  slots: readonly MemorySlot[],
  input: readonly MemorySlotInput[],
): ReadContent {
  const content: Record<string, string> = {};
  const problems: ErrorReason[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    const slot = slots.find(({ key }) => key === item.key);
    const problem = seen.has(item.key)
      ? { code: 'SLOT_TWICE', message: 'Ô này được gửi hai lần.' }
      : slot
        ? problemOf(slot, item)
        : { code: 'SLOT_UNKNOWN', message: 'Mẫu này không có ô này.' };
    seen.add(item.key);
    if (problem) {
      problems.push({ field: `slots.${item.key}`, ...problem });
      continue;
    }
    const value = item.text?.trim() || item.assetId?.toLowerCase();
    if (value) content[item.key] = value;
  }
  return problems.length > 0 ? { problems } : { content };
}

function problemOf(
  { type, maxLength = MEMORY_LIMITS.TEXT_LENGTH }: MemorySlot,
  { text, assetId }: MemorySlotInput,
): ErrorReason | undefined {
  if (type !== 'TEXT') {
    return text === undefined && assetId !== undefined && isUUID(assetId)
      ? undefined
      : { code: 'FILE_REQUIRED', message: 'Ô này cần một tệp.' };
  }
  if (text === undefined || assetId !== undefined) {
    return { code: 'TEXT_REQUIRED', message: 'Ô này cần chữ.' };
  }
  const typed = text.trim();
  if (memoryTextLength(typed) > maxLength) {
    return { code: 'TEXT_TOO_LONG', message: `Tối đa ${maxLength} ký tự.` };
  }
  // An id would be taken for a file.
  return CONTROL_CHARACTERS.test(typed) || isUUID(typed)
    ? { code: 'TEXT_INVALID', message: 'Chữ có ký tự không dùng được.' }
    : undefined;
}
