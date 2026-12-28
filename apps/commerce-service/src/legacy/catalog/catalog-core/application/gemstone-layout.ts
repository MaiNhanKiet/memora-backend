import { createHash } from 'node:crypto';

/**
 * CAT-LAYOUT (docs/plans/active/catalog-gemstone-layout.md): gemstone groups and slots of a ring
 * template, declared from the Staff Portal instead of the seed. Pure rules, no Prisma.
 */

export const GEMSTONE_LAYOUT_ERRORS = {
  invalid: 'GEMSTONE_LAYOUT_INVALID',
  changed: 'GEMSTONE_LAYOUT_CHANGED',
  locked: 'GEMSTONE_LAYOUT_LOCKED',
  slotInUse: 'GEMSTONE_SLOT_IN_USE',
} as const;

/** The only selection mode the catalog uses today; not part of the input. */
export const GEMSTONE_GROUP_SELECTION_MODE = 'INDEPENDENT';

const MAX_GROUPS = 20;
const MAX_SLOTS = 50;
const MAX_SLOT_INDEX = 999;
const GROUP_CODE = /^[A-Z0-9_]{2,60}$/;
const SLOT_CODE = /^[A-Za-z0-9_]{1,60}$/;
/** GLB node names as exported from Blender: no whitespace or control characters. */
const NODE_NAME = /^[A-Za-z0-9_.:-]{1,120}$/;
const GROUP_NAME_MAX = 120;

export interface GemstoneLayoutSlotValue {
  readonly code: string;
  readonly slotIndex: number;
  readonly glbNodeName: string;
}

export interface GemstoneLayoutGroupValue {
  readonly code: string;
  readonly name?: string;
  readonly isRequired: boolean;
  readonly sequenceNo: number;
  readonly slots: readonly GemstoneLayoutSlotValue[];
}

/** Stored layout, with ids. */
export interface StoredGemstoneSlot extends GemstoneLayoutSlotValue {
  readonly id: string;
}

export interface StoredGemstoneGroup extends Omit<
  GemstoneLayoutGroupValue,
  'slots'
> {
  readonly id: string;
  readonly slots: readonly StoredGemstoneSlot[];
}

export interface GemstoneLayoutSlotInput {
  readonly code?: string;
  readonly slotIndex?: number;
  readonly glbNodeName?: string;
}

export interface GemstoneLayoutGroupInput {
  readonly code?: string;
  readonly name?: string;
  readonly isRequired?: boolean;
  readonly sequenceNo?: number;
  readonly slots?: readonly GemstoneLayoutSlotInput[];
}

/** A broken layout rule; the message is the stable code plus the offending field. */
export class GemstoneLayoutRuleError extends Error {
  constructor(readonly field: string) {
    super(`${GEMSTONE_LAYOUT_ERRORS.invalid}:${field}`);
    this.name = 'GemstoneLayoutRuleError';
  }
}

/** Array check without narrowing the element type to any (gRPC input is not trusted). */
function isList(value: unknown): boolean {
  return Array.isArray(value);
}

function isPositiveInt(value: unknown, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= max
  );
}

/**
 * Validates and normalises a full layout. Defaults (D3): slot code `GEM_SLOT_<GROUP>_<index>`,
 * glbNodeName = slot code, sequenceNo = position (1-based). Codes and node names are unique.
 */
export function parseGemstoneLayout(
  input: readonly GemstoneLayoutGroupInput[] | undefined,
): GemstoneLayoutGroupValue[] {
  const groups = input ?? [];
  if (!isList(groups) || groups.length > MAX_GROUPS) {
    throw new GemstoneLayoutRuleError('groups');
  }
  const groupCodes = new Set<string>();
  const nodeNames = new Set<string>();
  let slotTotal = 0;

  const parsed = groups.map((group, g) => {
    const at = `groups[${g}]`;
    const code = group.code?.trim() ?? '';
    if (!GROUP_CODE.test(code) || groupCodes.has(code)) {
      throw new GemstoneLayoutRuleError(`${at}.code`);
    }
    groupCodes.add(code);
    const name = group.name?.trim() || undefined;
    if (name !== undefined && name.length > GROUP_NAME_MAX) {
      throw new GemstoneLayoutRuleError(`${at}.name`);
    }
    if (
      group.isRequired !== undefined &&
      typeof group.isRequired !== 'boolean'
    ) {
      throw new GemstoneLayoutRuleError(`${at}.isRequired`);
    }
    const sequenceNo = group.sequenceNo ?? g + 1;
    if (!isPositiveInt(sequenceNo, MAX_SLOT_INDEX)) {
      throw new GemstoneLayoutRuleError(`${at}.sequenceNo`);
    }
    const slotInputs = group.slots ?? [];
    if (!isList(slotInputs) || slotInputs.length === 0) {
      throw new GemstoneLayoutRuleError(`${at}.slots`);
    }
    slotTotal += slotInputs.length;
    if (slotTotal > MAX_SLOTS) throw new GemstoneLayoutRuleError('slots');

    const indexes = new Set<number>();
    const slotCodes = new Set<string>();
    const slots = slotInputs.map((slot, s) => {
      const slotAt = `${at}.slots[${s}]`;
      const slotIndex = slot.slotIndex ?? s + 1;
      if (!isPositiveInt(slotIndex, MAX_SLOT_INDEX) || indexes.has(slotIndex)) {
        throw new GemstoneLayoutRuleError(`${slotAt}.slotIndex`);
      }
      indexes.add(slotIndex);
      const slotCode = slot.code?.trim() || `GEM_SLOT_${code}_${slotIndex}`;
      if (!SLOT_CODE.test(slotCode) || slotCodes.has(slotCode)) {
        throw new GemstoneLayoutRuleError(`${slotAt}.code`);
      }
      slotCodes.add(slotCode);
      const glbNodeName = slot.glbNodeName?.trim() || slotCode;
      if (!NODE_NAME.test(glbNodeName) || nodeNames.has(glbNodeName)) {
        throw new GemstoneLayoutRuleError(`${slotAt}.glbNodeName`);
      }
      nodeNames.add(glbNodeName);
      return { code: slotCode, slotIndex, glbNodeName };
    });
    return {
      code,
      ...(name !== undefined ? { name } : {}),
      isRequired: group.isRequired ?? false,
      sequenceNo,
      slots: slots.sort((a, b) => a.slotIndex - b.slotIndex),
    };
  });
  return parsed.sort(compareGroups);
}

function compareGroups(
  a: { sequenceNo: number; code: string },
  b: { sequenceNo: number; code: string },
): number {
  return a.sequenceNo - b.sequenceNo || a.code.localeCompare(b.code);
}

/** Short sha256 of the layout (groups by sequenceNo then code, slots by index); stable for []. */
export function gemstoneLayoutRevision(
  groups: readonly GemstoneLayoutGroupValue[],
): string {
  const canonical = [...groups]
    .sort(compareGroups)
    .map((group) => [
      group.code,
      group.name ?? null,
      group.isRequired,
      group.sequenceNo,
      [...group.slots]
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map((slot) => [slot.slotIndex, slot.code, slot.glbNodeName]),
    ]);
  return createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex')
    .slice(0, 16);
}

/**
 * D2: an ACTIVE template keeps its structure (groups, flags, order, slot codes and indexes);
 * only glbNodeName may change, so orders that reference a slot stay valid.
 */
export function isNodeOnlyChange(
  stored: readonly GemstoneLayoutGroupValue[],
  next: readonly GemstoneLayoutGroupValue[],
): boolean {
  const shape = (groups: readonly GemstoneLayoutGroupValue[]) =>
    JSON.stringify(
      [...groups]
        .sort(compareGroups)
        .map((group) => [
          group.code,
          group.name ?? null,
          group.isRequired,
          group.sequenceNo,
          [...group.slots]
            .sort((a, b) => a.slotIndex - b.slotIndex)
            .map((slot) => [slot.slotIndex, slot.code]),
        ]),
    );
  return shape(stored) === shape(next);
}

export interface GemstoneLayoutPlan {
  /** Groups kept (matched by code) with their new values. */
  readonly updateGroups: readonly {
    readonly id: string;
    readonly value: GemstoneLayoutGroupValue;
  }[];
  readonly createGroups: readonly GemstoneLayoutGroupValue[];
  /** D4: removing a group also removes its compatibilities. */
  readonly deleteGroupIds: readonly string[];
  /** Slots of kept groups, matched by slotIndex. */
  readonly updateSlots: readonly {
    readonly id: string;
    readonly value: GemstoneLayoutSlotValue;
  }[];
  readonly createSlots: readonly {
    readonly groupId: string;
    readonly value: GemstoneLayoutSlotValue;
  }[];
  readonly deleteSlotIds: readonly string[];
}

/** Diff from the stored layout to the new one: groups match by code, slots by slotIndex. */
export function planGemstoneLayout(
  stored: readonly StoredGemstoneGroup[],
  next: readonly GemstoneLayoutGroupValue[],
): GemstoneLayoutPlan {
  const storedByCode = new Map(stored.map((group) => [group.code, group]));
  const nextCodes = new Set(next.map((group) => group.code));
  const updateGroups: { id: string; value: GemstoneLayoutGroupValue }[] = [];
  const createGroups: GemstoneLayoutGroupValue[] = [];
  const updateSlots: { id: string; value: GemstoneLayoutSlotValue }[] = [];
  const createSlots: { groupId: string; value: GemstoneLayoutSlotValue }[] = [];
  const deleteSlotIds: string[] = [];

  for (const group of next) {
    const current = storedByCode.get(group.code);
    if (!current) {
      createGroups.push(group);
      continue;
    }
    updateGroups.push({ id: current.id, value: group });
    const slotsByIndex = new Map(
      current.slots.map((slot) => [slot.slotIndex, slot]),
    );
    const keptIndexes = new Set(group.slots.map((slot) => slot.slotIndex));
    for (const slot of group.slots) {
      const existing = slotsByIndex.get(slot.slotIndex);
      if (existing) updateSlots.push({ id: existing.id, value: slot });
      else createSlots.push({ groupId: current.id, value: slot });
    }
    for (const slot of current.slots) {
      if (!keptIndexes.has(slot.slotIndex)) deleteSlotIds.push(slot.id);
    }
  }
  return {
    updateGroups,
    createGroups,
    deleteGroupIds: stored
      .filter((group) => !nextCodes.has(group.code))
      .map((group) => group.id),
    updateSlots,
    createSlots,
    deleteSlotIds,
  };
}
