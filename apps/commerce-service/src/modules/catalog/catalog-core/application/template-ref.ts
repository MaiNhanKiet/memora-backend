/**
 * Resolves the template a customer names in the consultation chat ("SIGNET_001",
 * "signet vân tay") or the FE sends by id. Pure: the caller loads the rows.
 */
export const TEMPLATE_REF_STATUSES = [
  'MATCHED',
  'AMBIGUOUS',
  'NOT_SOLD',
  'NOT_FOUND',
] as const;
export type TemplateRefStatus = (typeof TEMPLATE_REF_STATUSES)[number];

export const MAX_REF_MATCHES = 3;
export const MAX_REF_LENGTH = 120;

export interface TemplateRefRow {
  id: string;
  code: string;
  name: string;
  status: string;
}

export type TemplateRef = { id: string } | { text: string };

export interface TemplateRefMatch {
  status: TemplateRefStatus;
  /** ACTIVE template ids for MATCHED (1) and AMBIGUOUS (2..3); empty otherwise. */
  ids: string[];
}

/** Words that name a ring in general, not a particular template. */
const STOP_WORDS = new Set([
  'nhan',
  'mau',
  'cai',
  'chiec',
  'ring',
  'memora',
  'edition',
  'the',
  'nay',
  'do',
  'kia',
  'a',
]);

/** Vietnamese descriptions of words used in template names. */
const SYNONYMS: ReadonlyArray<[string, string]> = [
  ['van tay', 'fingerprint'],
  ['song am', 'soundwave'],
  ['song giong noi', 'soundwave'],
  ['co dien', 'classic'],
  ['hinh hoc', 'geometric'],
  ['da quy', 'gemstone'],
  ['gan da', 'gemstone'],
  ['ban to', 'bold'],
];

export function normalizeRef(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokens(value: string): string[] {
  return normalizeRef(value)
    .split(' ')
    .filter((t) => t !== '')
    .map((t) => (/^\d+$/.test(t) ? String(Number(t)) : t));
}

function refTokens(text: string): string[] {
  let normalized = ` ${normalizeRef(text)} `;
  for (const [from, to] of SYNONYMS) {
    normalized = normalized.split(` ${from} `).join(` ${to} `);
  }
  return [...new Set(tokens(normalized).filter((t) => !STOP_WORDS.has(t)))];
}

const compact = (value: string): string =>
  normalizeRef(value).replace(/ /g, '');

function outcome(rows: TemplateRefRow[]): TemplateRefMatch {
  const active = rows.filter((r) => r.status === 'ACTIVE');
  if (active.length === 0) {
    return { status: rows.length > 0 ? 'NOT_SOLD' : 'NOT_FOUND', ids: [] };
  }
  return {
    status: active.length === 1 ? 'MATCHED' : 'AMBIGUOUS',
    ids: active.slice(0, MAX_REF_MATCHES).map((r) => r.id),
  };
}

/**
 * By id: that template. By text: an exact or prefix code match first ("signet 001" ->
 * SIGNET_001_FP), else templates whose code + name contain every meaningful word.
 * Inactive matches only count when no ACTIVE template matches (NOT_SOLD).
 */
export function matchTemplateRef(
  rows: TemplateRefRow[],
  ref: TemplateRef,
): TemplateRefMatch {
  if ('id' in ref) {
    return outcome(rows.filter((r) => r.id === ref.id));
  }
  const wanted = refTokens(ref.text);
  if (wanted.length === 0) {
    return { status: 'NOT_FOUND', ids: [] };
  }
  const wantedCompact = compact(ref.text);
  const byCode = rows.filter((r) => {
    const code = compact(r.code);
    return (
      code === wantedCompact ||
      (/\d/.test(wantedCompact) &&
        wantedCompact.length >= 4 &&
        code.startsWith(wantedCompact))
    );
  });
  if (byCode.length > 0) {
    return outcome(byCode);
  }
  const byWords = rows.filter((r) => {
    const have = new Set(tokens(`${r.code} ${r.name}`));
    return wanted.every((t) => have.has(t));
  });
  return outcome(byWords);
}
