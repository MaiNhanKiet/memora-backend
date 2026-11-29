import type { BudgetVnd, NeedProfile, Slots } from './consultation.types';

const STRING_KEYS = [
  'occasion',
  'recipient',
  'personalization',
  'ring_size',
  'deadline',
  'product_ref',
  'issue_type',
] as const;
const LIST_KEYS = ['material', 'gemstone', 'style'] as const;
const MAX_TEXT = 100;
const MAX_LIST = 10;

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().slice(0, MAX_TEXT);
  return trimmed === '' ? null : trimmed;
}

function cleanList(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const items = value
    .map(cleanText)
    .filter((item): item is string => item !== null)
    .slice(0, MAX_LIST);
  return items.length === 0 ? null : items;
}

function cleanMoney(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function cleanBudget(value: unknown): BudgetVnd | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const min = cleanMoney(record.min);
  const max = cleanMoney(record.max);
  return min === null && max === null ? null : { min, max };
}

/** Reads a stored profile defensively: only known keys with valid types survive. */
export function readNeedProfile(json: unknown): NeedProfile {
  if (typeof json !== 'object' || json === null) {
    return {};
  }
  const record = (json as Record<string, unknown>).profile ?? json;
  if (typeof record !== 'object' || record === null) {
    return {};
  }
  const source = record as Record<string, unknown>;
  const profile: NeedProfile = {};
  for (const key of STRING_KEYS) {
    const value = cleanText(source[key]);
    if (value !== null) {
      profile[key] = value;
    }
  }
  for (const key of LIST_KEYS) {
    const value = cleanList(source[key]);
    if (value !== null) {
      profile[key] = value;
    }
  }
  const budget = cleanBudget(source.budget_vnd);
  if (budget !== null) {
    profile.budget_vnd = budget;
  }
  if (source.quantity === 1 || source.quantity === 2) {
    profile.quantity = source.quantity;
  }
  return profile;
}

/**
 * Merges the slots of the current turn into the conversation profile
 * (routing policy item 2). A new value overrides the old one; a null slot keeps it.
 * An explicit "no stone" (`gemstone` contains `none`) replaces every earlier stone.
 * `topic` and `order_ref` are per-turn values and never join the profile.
 */
export function mergeNeedProfile(
  current: NeedProfile,
  slots: Slots,
): NeedProfile {
  const merged: NeedProfile = { ...current };
  for (const key of STRING_KEYS) {
    const value = cleanText(slots[key]);
    if (value !== null) {
      merged[key] = value;
    }
  }
  for (const key of LIST_KEYS) {
    const value = cleanList(slots[key]);
    if (value !== null) {
      merged[key] = value;
    }
  }
  if (merged.gemstone?.includes('none') === true) {
    merged.gemstone = ['none'];
  }
  const budget = cleanBudget(slots.budget_vnd);
  if (budget !== null) {
    const previous = current.budget_vnd;
    merged.budget_vnd = {
      min: budget.min ?? previous?.min ?? null,
      max: budget.max ?? previous?.max ?? null,
    };
  }
  if (slots.quantity === 1 || slots.quantity === 2) {
    merged.quantity = slots.quantity;
  }
  return merged;
}

export function hasBudget(profile: NeedProfile): boolean {
  const budget = profile.budget_vnd;
  return (
    budget !== undefined &&
    budget !== null &&
    (budget.min !== null || budget.max !== null)
  );
}
