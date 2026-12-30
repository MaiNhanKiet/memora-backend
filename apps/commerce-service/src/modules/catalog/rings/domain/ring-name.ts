/** A ring template a customer may have named. */
export interface NamedRing {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isPublished: boolean;
}

export type RingNameMatch =
  | { readonly status: 'MATCHED' | 'AMBIGUOUS'; readonly ids: string[] }
  | { readonly status: 'NOT_SOLD' | 'NOT_FOUND'; readonly ids: [] };

const MAX_MATCHES = 3;

/** Words that name a ring in general, not a particular one. */
const GENERAL_WORDS = new Set(
  'nhan mau cai chiec ring memora edition the nay do kia a'.split(' '),
);

/** Vietnamese words for the English ones in the names of rings. */
const SYNONYMS: readonly (readonly [string, string])[] = [
  ['van tay', 'fingerprint'],
  ['song am', 'soundwave'],
  ['song giong noi', 'soundwave'],
  ['co dien', 'classic'],
  ['hinh hoc', 'geometric'],
  ['da quy', 'gemstone'],
  ['gan da', 'gemstone'],
  ['ban to', 'bold'],
];

/**
 * A code, whole or its beginning ("signet 001" is SIGNET_001_FP), otherwise the rings whose code
 * and name have every word that means something. A ring that is not published only counts when no
 * published one matches.
 */
export function matchRingName(
  rings: readonly NamedRing[],
  text: string,
): RingNameMatch {
  const wanted = wordsOf(translate(text)).filter(
    (word) => !GENERAL_WORDS.has(word),
  );
  if (wanted.length === 0) return { status: 'NOT_FOUND', ids: [] };
  const wantedCode = compact(text);
  const byCode = rings.filter(({ code }) => {
    const own = compact(code);
    return (
      own === wantedCode ||
      // Without a number a beginning is a word, not a code.
      (/\d/.test(wantedCode) &&
        wantedCode.length >= 4 &&
        own.startsWith(wantedCode))
    );
  });
  if (byCode.length > 0) return outcome(byCode);
  return outcome(
    rings.filter(({ code, name }) => {
      const own = new Set([
        ...wordsOf(`${code} ${name}`),
        ...wordsOf(translate(name)),
      ]);
      return wanted.every((word) => own.has(word));
    }),
  );
}

export function outcome(rings: readonly NamedRing[]): RingNameMatch {
  const published = rings.filter(({ isPublished }) => isPublished);
  if (published.length === 0) {
    return { status: rings.length > 0 ? 'NOT_SOLD' : 'NOT_FOUND', ids: [] };
  }
  return {
    status: published.length === 1 ? 'MATCHED' : 'AMBIGUOUS',
    ids: published.slice(0, MAX_MATCHES).map(({ id }) => id),
  };
}

/** Without accents, capitals and signs. */
function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compact(value: string): string {
  return plain(value).replaceAll(' ', '');
}

function translate(value: string): string {
  return SYNONYMS.reduce(
    (text, [from, to]) => text.replaceAll(` ${from} `, ` ${to} `),
    ` ${plain(value)} `,
  );
}

/** `001` and `1` are the same word. */
function wordsOf(value: string): string[] {
  return plain(value)
    .split(' ')
    .filter((word) => word !== '')
    .map((word) => (/^\d+$/.test(word) ? String(Number(word)) : word));
}
