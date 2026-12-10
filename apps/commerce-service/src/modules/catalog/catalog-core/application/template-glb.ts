/**
 * CAT-GLB01: server-side reading of an uploaded template GLB, without a 3D library.
 * Only the 12-byte GLB header and the first (JSON) chunk are read.
 */

export const GLB_CONTENT_TYPE = 'model/gltf-binary';
export const GLB_MAX_BYTES = 25 * 1024 * 1024;
/** 12-byte GLB header plus the 8-byte header of the first chunk. */
export const GLB_PREFIX_BYTES = 20;
/** The JSON chunk is read into memory; a larger one is refused. */
export const GLB_JSON_MAX_BYTES = 8 * 1024 * 1024;
export const ENGRAVE_SURFACE_NODE = 'ENGRAVE_SURFACE';
export const ENGRAVE_JSON_KEY = 'memora_engrave_json';
/** gemstone_slots.glb_node_name is VARCHAR(120). */
export const GLB_NODE_NAME_MAX = 120;
/** Packages that engrave on the ring and need an ENGRAVE_SURFACE node. */
export const ENGRAVING_PACKAGES: readonly string[] = [
  'FINGERPRINT',
  'SOUNDWAVE',
];

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // "JSON"

export interface GlbIssue {
  readonly code: string;
  readonly message: string;
  readonly field: string;
}

export interface GlbNode {
  readonly name?: string;
  readonly extras?: unknown;
}

/** A gemstone slot of the template, with its group, for the mapping. */
export interface GlbSlot {
  readonly id: string;
  readonly code: string;
  readonly slotIndex: number;
  readonly groupCode: string;
  readonly glbNodeName: string;
}

export interface SlotNodePair {
  readonly slotId: string;
  readonly nodeName: string;
}

export type GlbHeaderResult =
  | { readonly ok: true; readonly jsonLength: number }
  | { readonly ok: false; readonly issue: GlbIssue };

export type GlbJsonResult =
  | { readonly ok: true; readonly nodes: readonly GlbNode[] }
  | { readonly ok: false; readonly issue: GlbIssue };

const issue = (code: string, message: string, field = ''): GlbIssue => ({
  code,
  message,
  field,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks the GLB header (magic "glTF", version 2, total length equal to the stored object size)
 * and that the first chunk is a JSON chunk that fits in the file. `prefix` holds the first
 * GLB_PREFIX_BYTES bytes of the object.
 */
export function readGlbHeader(
  prefix: Uint8Array,
  objectSize: number,
): GlbHeaderResult {
  if (prefix.length < 12) {
    return {
      ok: false,
      issue: issue('GLB_MAGIC_INVALID', 'File is too short to be a GLB'),
    };
  }
  const view = new DataView(prefix.buffer, prefix.byteOffset, prefix.length);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return {
      ok: false,
      issue: issue('GLB_MAGIC_INVALID', 'File is not a binary glTF (GLB)'),
    };
  }
  const version = view.getUint32(4, true);
  if (version !== GLB_VERSION) {
    return {
      ok: false,
      issue: issue(
        'GLB_VERSION_UNSUPPORTED',
        `GLB version ${version} is not supported; expected 2`,
      ),
    };
  }
  const length = view.getUint32(8, true);
  if (length !== objectSize) {
    return {
      ok: false,
      issue: issue(
        'GLB_LENGTH_MISMATCH',
        `GLB header length ${length} does not match the file size ${objectSize}`,
      ),
    };
  }
  if (prefix.length < GLB_PREFIX_BYTES) {
    return {
      ok: false,
      issue: issue('GLB_JSON_CHUNK_INVALID', 'GLB has no JSON chunk'),
    };
  }
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== CHUNK_JSON) {
    return {
      ok: false,
      issue: issue(
        'GLB_JSON_CHUNK_INVALID',
        'The first GLB chunk is not a JSON chunk',
      ),
    };
  }
  if (
    jsonLength < 2 ||
    GLB_PREFIX_BYTES + jsonLength > objectSize ||
    jsonLength > GLB_JSON_MAX_BYTES
  ) {
    return {
      ok: false,
      issue: issue(
        'GLB_JSON_CHUNK_INVALID',
        `GLB JSON chunk length ${jsonLength} is invalid`,
      ),
    };
  }
  return { ok: true, jsonLength };
}

/** Parses the JSON chunk: an object with asset.version 2.x and an optional nodes array. */
export function parseGlbJson(bytes: Uint8Array): GlbJsonResult {
  let document: unknown;
  try {
    document = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return {
      ok: false,
      issue: issue('GLB_JSON_INVALID', 'GLB JSON chunk is not valid JSON'),
    };
  }
  if (!isRecord(document)) {
    return {
      ok: false,
      issue: issue('GLB_JSON_INVALID', 'GLB JSON chunk is not an object'),
    };
  }
  const asset = isRecord(document.asset) ? document.asset : undefined;
  const version = typeof asset?.version === 'string' ? asset.version : '';
  if (!/^2\.\d+$/.test(version)) {
    return {
      ok: false,
      issue: issue(
        'GLB_ASSET_VERSION_UNSUPPORTED',
        `glTF asset.version '${version}' is not supported; expected 2.x`,
      ),
    };
  }
  const rawNodes = Array.isArray(document.nodes) ? document.nodes : [];
  const nodes: GlbNode[] = rawNodes.map((node: unknown) =>
    isRecord(node)
      ? {
          ...(typeof node.name === 'string' ? { name: node.name } : {}),
          ...(node.extras !== undefined ? { extras: node.extras } : {}),
        }
      : {},
  );
  return { ok: true, nodes };
}

/** Node names in document order (unnamed nodes skipped; duplicates kept). */
export function glbNodeNames(nodes: readonly GlbNode[]): string[] {
  return nodes.flatMap((node) =>
    node.name !== undefined && node.name !== '' ? [node.name] : [],
  );
}

/**
 * Node names tried for a slot, in order (compared case-insensitively):
 * 1. the node name the slot uses today (keeps an existing mapping when the GLB is re-exported);
 * 2. the slot code (seeded slots use the node name as code, e.g. GEM_SLOT_MAIN_LEFT);
 * 3. GEM_SLOT_<GROUP>_<INDEX> with the full gemstone group code (GEM_SLOT_MAIN_GEMS_2);
 * 4. GEM_SLOT_<GROUP>_<INDEX> with a trailing _GEM / _GEMS removed (GEM_SLOT_MAIN_2).
 */
export function slotNodeCandidates(slot: GlbSlot): string[] {
  const group = slot.groupCode.toUpperCase();
  const shortGroup = group.replace(/_GEMS?$/, '');
  const candidates = [
    slot.glbNodeName,
    slot.code,
    `GEM_SLOT_${group}_${slot.slotIndex}`,
    `GEM_SLOT_${shortGroup}_${slot.slotIndex}`,
  ].filter((name) => name !== '');
  return [...new Set(candidates)];
}

/**
 * Suggested slot -> node pairs. Slots are taken in the given order; each node serves one slot
 * and a name present more than once in the GLB is never suggested. A slot without a match gets
 * an empty node name.
 */
export function suggestSlotMapping(
  slots: readonly GlbSlot[],
  nodeNames: readonly string[],
): SlotNodePair[] {
  const byUpper = new Map<string, string | null>();
  for (const name of nodeNames) {
    const key = name.toUpperCase();
    byUpper.set(key, byUpper.has(key) ? null : name);
  }
  const claimed = new Set<string>();
  return slots.map((slot) => {
    for (const candidate of slotNodeCandidates(slot)) {
      const actual = byUpper.get(candidate.toUpperCase());
      if (actual && !claimed.has(actual)) {
        claimed.add(actual);
        return { slotId: slot.id, nodeName: actual };
      }
    }
    return { slotId: slot.id, nodeName: '' };
  });
}

/**
 * Checks a full mapping: every slot exactly once, known slots only, each node present exactly
 * once in the GLB (exact name), used by one slot, and short enough for glb_node_name.
 */
export function validateSlotMapping(
  slots: readonly GlbSlot[],
  mapping: readonly SlotNodePair[],
  nodeNames: readonly string[],
): GlbIssue[] {
  const issues: GlbIssue[] = [];
  const counts = new Map<string, number>();
  for (const name of nodeNames) counts.set(name, (counts.get(name) ?? 0) + 1);
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const seenSlots = new Set<string>();
  const usedNodes = new Set<string>();

  for (const pair of mapping) {
    const slot = slotById.get(pair.slotId);
    if (!slot) {
      issues.push(
        issue(
          'GLB_MAPPING_SLOT_UNKNOWN',
          `Slot ${pair.slotId} is not a gemstone slot of this template`,
          pair.slotId,
        ),
      );
      continue;
    }
    if (seenSlots.has(slot.id)) {
      issues.push(
        issue(
          'GLB_MAPPING_SLOT_DUPLICATE',
          `Slot ${slot.code} is mapped more than once`,
          slot.code,
        ),
      );
      continue;
    }
    seenSlots.add(slot.id);
    const nodeName = pair.nodeName;
    if (nodeName === '') continue; // reported below as missing
    if (nodeName.length > GLB_NODE_NAME_MAX) {
      issues.push(
        issue(
          'GLB_NODE_NAME_TOO_LONG',
          `Node name for slot ${slot.code} is longer than ${GLB_NODE_NAME_MAX} characters`,
          slot.code,
        ),
      );
      continue;
    }
    const count = counts.get(nodeName) ?? 0;
    if (count === 0) {
      issues.push(
        issue(
          'GLB_NODE_NOT_FOUND',
          `Node ${nodeName} for slot ${slot.code} is not in the GLB`,
          slot.code,
        ),
      );
    } else if (count > 1) {
      issues.push(
        issue(
          'GLB_NODE_NAME_AMBIGUOUS',
          `Node name ${nodeName} for slot ${slot.code} appears ${count} times in the GLB`,
          slot.code,
        ),
      );
    } else if (usedNodes.has(nodeName)) {
      issues.push(
        issue(
          'GLB_NODE_REUSED',
          `Node ${nodeName} is mapped to more than one slot`,
          slot.code,
        ),
      );
    }
    usedNodes.add(nodeName);
  }

  const mapped = new Set(
    mapping.filter((pair) => pair.nodeName !== '').map((pair) => pair.slotId),
  );
  for (const slot of slots) {
    if (!mapped.has(slot.id)) {
      issues.push(
        issue(
          'GLB_SLOT_NODE_MISSING',
          `No GLB node for gemstone slot ${slot.code}`,
          slot.code,
        ),
      );
    }
  }
  return issues;
}

/** Sent instead of a revision when the client saw no pending GLB. */
export const NO_PENDING_GLB = 'NONE';

/**
 * FE review 10/12 item 09: an upload replaces the pending GLB the client last read. With a pending
 * GLB the expected revision is required and must match; without one it must be absent or NONE.
 * Returns the 409 message GLB_PENDING_CHANGED:<revision|NONE>, or undefined when allowed.
 */
export function pendingGlbReplaceConflict(
  storedRevision: string | undefined,
  expectedRevision: string | undefined,
): string | undefined {
  const seen =
    !expectedRevision || expectedRevision === NO_PENDING_GLB
      ? undefined
      : expectedRevision;
  return seen === storedRevision
    ? undefined
    : `GLB_PENDING_CHANGED:${storedRevision ?? NO_PENDING_GLB}`;
}

export function requiresEngraveSurface(packages: readonly string[]): boolean {
  return packages.some((pkg) => ENGRAVING_PACKAGES.includes(pkg));
}

/**
 * Reads `memora_engrave_json` (object or JSON string) from the extras of the ENGRAVE_SURFACE node
 * (glTF extras = three.js userData). The value has the shape of ring_templates.engrave_spec_json and
 * needs an `engrave_surface` object. When `required` is false a missing or unreadable spec is not an
 * error, it is just not extracted.
 */
export function readEngraveSpec(
  nodes: readonly GlbNode[],
  required: boolean,
): { spec?: Record<string, unknown>; issues: GlbIssue[] } {
  const fail = (code: string, message: string) =>
    required
      ? { issues: [issue(code, message, ENGRAVE_SURFACE_NODE)] }
      : { issues: [] };

  const node = nodes.find((n) => n.name === ENGRAVE_SURFACE_NODE);
  if (!node) {
    return fail(
      'GLB_ENGRAVE_SURFACE_MISSING',
      `A template with FINGERPRINT or SOUNDWAVE needs a ${ENGRAVE_SURFACE_NODE} node`,
    );
  }
  const raw = isRecord(node.extras) ? node.extras[ENGRAVE_JSON_KEY] : undefined;
  if (raw === undefined || raw === null || raw === '') {
    return fail(
      'GLB_ENGRAVE_SPEC_MISSING',
      `${ENGRAVE_SURFACE_NODE} has no ${ENGRAVE_JSON_KEY} in extras`,
    );
  }
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return fail(
        'GLB_ENGRAVE_SPEC_INVALID',
        `${ENGRAVE_JSON_KEY} is not valid JSON`,
      );
    }
  }
  if (!isRecord(value) || !isRecord(value.engrave_surface)) {
    return fail(
      'GLB_ENGRAVE_SPEC_INVALID',
      `${ENGRAVE_JSON_KEY} must be an object with an engrave_surface object`,
    );
  }
  return { spec: value, issues: [] };
}
