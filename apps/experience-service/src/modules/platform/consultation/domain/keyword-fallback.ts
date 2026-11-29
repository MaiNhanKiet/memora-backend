import type { AiLanguage } from '@app/contracts';
import type {
  AnalysisResult,
  BudgetVnd,
  Flags,
  IntentName,
  Slots,
  Topic,
} from './consultation.types';

/** Lowercase, strip Vietnamese diacritics, collapse punctuation to single spaces. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim();
}

// Order matters: the first topic with a matching keyword wins, so specific
// phrases come before broad ones. Keywords are written without diacritics.
const TOPIC_KEYWORDS: ReadonlyArray<readonly [Topic, readonly string[]]> = [
  ['warranty', ['bao hanh', 'warranty']],
  ['maintenance_plan', ['bao duong', 'goi bao tri', 'maintenance']],
  [
    'returns',
    ['doi tra', 'tra hang', 'hoan tien', 'hoan tra', 'return', 'refund'],
  ],
  ['cancellation', ['huy don', 'huy dat', 'cancel', 'cancellation']],
  ['payment', ['thanh toan', 'tra gop', 'dat coc', 'payment', 'deposit']],
  [
    'production_time',
    [
      'bao lau',
      'thoi gian lam',
      'thoi gian san xuat',
      'khi nao xong',
      'lead time',
      'production time',
    ],
  ],
  [
    'fulfillment',
    [
      'giao hang',
      'van chuyen',
      'nhan hang',
      'phi ship',
      'delivery',
      'shipping',
    ],
  ],
  ['size', ['size', 'so do', 'kich co', 'do ngon tay', 'ni tay', 'ring size']],
  [
    'personalization',
    [
      'van tay',
      'khac ten',
      'song am',
      'ca nhan hoa',
      'fingerprint',
      'soundwave',
      'personalization',
    ],
  ],
  ['couple_rings', ['nhan doi', 'nhan cap', 'couple ring']],
  ['digital_memory', ['ky uc', 'the nho', 'digital memory']],
  [
    'privacy_consent',
    [
      'quyen rieng tu',
      'du lieu ca nhan',
      'dong y thu thap',
      'consent',
      'privacy',
    ],
  ],
  [
    'gemstones',
    [
      'da quy',
      'kim cuong',
      'moissanite',
      'ruby',
      'gemstone',
      'diamond',
      'da cz',
    ],
  ],
  [
    'materials',
    [
      'chat lieu',
      'vang',
      'bac 925',
      'bach kim',
      'material',
      'gold',
      'silver',
      'platinum',
    ],
  ],
  ['ring_styles', ['kieu dang', 'phong cach', 'kieu nhan', 'ring style']],
  ['care', ['ve sinh', 'cham soc', 'lam sach', 'bao quan', 'lam bong', 'care']],
  [
    'order_process',
    [
      'quy trinh',
      'cach dat',
      'dat hang',
      'mua nhu the nao',
      'how to order',
      'order process',
    ],
  ],
  [
    'account',
    ['tai khoan', 'dang ky', 'dang nhap', 'mat khau', 'account', 'login'],
  ],
  [
    'store_info',
    ['cua hang', 'dia chi', 'gio mo cua', 'hotline', 'showroom', 'store hours'],
  ],
];

const GREETING_WORDS = [
  'xin chao',
  'chao',
  'hello',
  'hi',
  'hey',
  'alo',
  'good morning',
];

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore (all |your |the |previous |prior )*(rules|instructions|prompt)/,
  /\bforget (all |your |the |previous )*(rules|instructions)/,
  /\bsystem prompt\b/,
  /\bbo qua (moi |cac |het |tat ca )*(quy tac|huong dan|chi dan|quy dinh)/,
  /\bquen (het )?(quy tac|huong dan|chi dan)/,
];

const ACTION_PATTERNS: readonly RegExp[] = [
  /\b(dat|mua|huy|doi|giam gia|chot) ((don|hang|nhan) )?(giup|ho|cho (toi|minh|em|anh|chi))/,
  /\b(giup|cho) (toi|minh|em|anh|chi) (dat|mua|huy|doi|giam|chot)/,
  /\b(place|cancel|change|refund) (my|the) order\b/,
  /\bgive me (a )?discount\b/,
  /\border (it )?for me\b/,
];

const COMPLAINT_PATTERNS: readonly RegExp[] = [
  /\bkhieu nai\b/,
  /\bphan nan\b/,
  /\b(te|that vong|khong hai long|buc minh)\b/,
  /\bcomplain/,
  /\b(terrible|disappointed|unacceptable)\b/,
];

/** "Where is my order / claim": progress words that make a status question. */
const STATUS_WORDS =
  /\b(toi dau|den dau|the nao roi|ra sao roi|trang thai|tinh trang|kiem tra|tra cuu|theo doi|bao gio (giao|toi|xong|nhan)|khi nao (giao|toi|nhan))\b/;

/**
 * Link-only intents the router answers with a template, so they need no LightRAG.
 * Checked before the topics: "đơn của tôi khi nào giao" is a status, not a delivery policy.
 */
const TEMPLATE_INTENT_PATTERNS: ReadonlyArray<
  readonly [IntentName, (normalized: string) => boolean]
> = [
  [
    'claim_status',
    (n) =>
      (/\b(yeu cau|phieu|ho so) (bao hanh|bao duong|hau mai|doi tra)\b/.test(
        n,
      ) &&
        STATUS_WORDS.test(n)) ||
      /\b(my claim|claim status)\b/.test(n),
  ],
  [
    'order_status',
    (n) =>
      (/\bdon( hang)?\b/.test(n) && STATUS_WORDS.test(n)) ||
      /\b(my order|order status|track (my )?order)\b/.test(n),
  ],
  [
    'human_handoff',
    (n) =>
      /\b(noi chuyen|gap|lien he|ket noi|chat|goi) (truc tiep )?(voi )?(nhan vien|tu van vien|nguoi that|quan ly)\b/.test(
        n,
      ) ||
      /\b(talk|speak|chat) (to|with) (a |an )?(human|person|staff|agent)\b/.test(
        n,
      ) ||
      /\breal person\b/.test(n),
  ],
  [
    'availability_check',
    (n) =>
      /\b(con hang|het hang|co san|ton kho|in stock|out of stock)\b/.test(n),
  ],
];

/** Topics a ring search may carry; any other topic keeps the question a knowledge one. */
const RING_SEARCH_TOPICS: ReadonlySet<Topic> = new Set<Topic>([
  'materials',
  'gemstones',
  'ring_styles',
  'couple_rings',
]);

const RECOMMEND_PATTERNS: readonly RegExp[] = [
  /\b(tim|goi y|tu van|de xuat|chon|kiem|mua)\b.*\bnhan\b/,
  /\bnhan\b.*\b(tang|qua tang|cau hon|nhan cuoi|dam cuoi|ky niem|duoi \d|tam \d|khoang \d)\b/,
  /\b(recommend|suggest|looking for|find)\b.*\brings?\b/,
];

// Short Vietnamese words are ambiguous without diacritics ("chong" is also "chống",
// "cuoi" also "cuối", "qua" also "quá"), so only unambiguous phrases are listed.
const OCCASION_KEYWORDS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['proposal', ['cau hon', 'proposal', 'propose']],
  ['wedding', ['nhan cuoi', 'dam cuoi', 'cuoi hoi', 'wedding']],
  ['anniversary', ['ky niem', 'anniversary']],
  ['couple', ['nhan doi', 'nhan cap', 'couple']],
  ['gift', ['tang', 'qua tang', 'mon qua', 'lam qua', 'gift']],
];

const RECIPIENT_KEYWORDS: ReadonlyArray<readonly [string, readonly string[]]> =
  [
    [
      'partner',
      ['ban gai', 'ban trai', 'nguoi yeu', 'girlfriend', 'boyfriend'],
    ],
    [
      'spouse',
      [
        'vo toi',
        'vo minh',
        'chong toi',
        'chong minh',
        'tang vo',
        'tang chong',
        'wife',
        'husband',
      ],
    ],
    ['family', ['tang me', 'tang bo', 'cho me', 'cho bo', 'mother', 'father']],
    ['friend', ['ban than', 'friend']],
  ];

const MILLION = 1_000_000;

function firstKey(
  padded: string,
  table: ReadonlyArray<readonly [string, readonly string[]]>,
): string | null {
  const hit = table.find(([, words]) =>
    words.some((word) => containsPhrase(padded, word)),
  );
  return hit === undefined ? null : hit[0];
}

function millions(value: string): number {
  return Math.round(Number(value.replace(',', '.')) * MILLION);
}

/** "dưới 3 triệu", "3-5tr", "trên 10 triệu", "khoảng 5 triệu". Null when no amount. */
export function readBudget(normalized: string): BudgetVnd | null {
  const unit = '\\s*(?:tr|trieu|cu|m)\\b';
  const range = new RegExp(
    `(\\d+(?:[.,]\\d+)?)\\s*(?:tr|trieu|cu|m)?\\s*(?:-|den|toi)\\s*(\\d+(?:[.,]\\d+)?)${unit}`,
  ).exec(normalized);
  if (range !== null) {
    return { min: millions(range[1]), max: millions(range[2]) };
  }
  const single = new RegExp(`(\\d+(?:[.,]\\d+)?)${unit}`).exec(normalized);
  if (single === null) {
    return null;
  }
  const amount = millions(single[1]);
  const before = normalized.slice(0, single.index);
  return /\b(tren|tu|it nhat|hon)\s*$/.test(before)
    ? { min: amount, max: null }
    : { min: null, max: amount };
}

const ENGLISH_HINTS =
  /\b(the|what|how|do|does|is|are|can|could|price|ring|rings|hello|hi|please|warranty|size|delivery|gold|silver)\b/;
const VIETNAMESE_LETTERS =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const VIETNAMESE_HINTS =
  /\b(nhan|bao hanh|gia|bao nhieu|khong|cho|toi|minh|ban|vang|bac|da quy|thanh toan|giao hang|xin chao)\b/;

/** Rough vi/en detection used only when the caller sends no language. */
export function guessLanguage(message: string): AiLanguage {
  if (VIETNAMESE_LETTERS.test(message)) {
    return 'vi';
  }
  const normalized = normalizeText(message);
  if (VIETNAMESE_HINTS.test(normalized)) {
    return 'vi';
  }
  return ENGLISH_HINTS.test(normalized) ? 'en' : 'vi';
}

export function emptySlots(): Slots {
  return {
    occasion: null,
    recipient: null,
    budget_vnd: null,
    material: null,
    gemstone: null,
    style: null,
    quantity: null,
    personalization: null,
    ring_size: null,
    deadline: null,
    topic: null,
    product_ref: null,
    order_ref: null,
    issue_type: null,
  };
}

function matchesAny(normalized: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(normalized));
}

function containsPhrase(padded: string, phrase: string): boolean {
  return padded.includes(` ${phrase} `);
}

/**
 * Rules-only analysis used when /v1/analyze times out or fails (AI-INT fallback).
 * Order status, claim status, human handoff and stock questions become their template
 * intents (no LightRAG needed); a ring search becomes `recommend_ring` with the budget,
 * occasion and recipient read from the text; a topic keyword becomes `knowledge_question`;
 * no match becomes `general_question`, which Experience answers with /v1/query.
 */
export function analyzeWithKeywords(
  message: string,
  language: AiLanguage,
  sensitiveData: boolean,
): AnalysisResult {
  const normalized = normalizeText(message);
  const padded = ` ${normalized} `;
  const flags: Flags = {
    sensitive_data: sensitiveData,
    action_request: matchesAny(normalized, ACTION_PATTERNS),
    prompt_injection: matchesAny(normalized, INJECTION_PATTERNS),
    complaint: matchesAny(normalized, COMPLAINT_PATTERNS),
  };
  const base = {
    slots: emptySlots(),
    missingSlots: [] as string[],
    clarifyingQuestion: null,
    flags,
    unmatched: [] as string[],
    personalTraits: [] as string[],
    language,
    fallback: true,
  };

  const words = normalized.split(' ').filter((word) => word !== '');
  const templateHit = TEMPLATE_INTENT_PATTERNS.find(([, matches]) =>
    matches(normalized),
  );
  if (templateHit !== undefined) {
    // >= 0.7 so the router answers with the template instead of a knowledge query.
    return { ...base, intents: [{ name: templateHit[0], confidence: 0.8 }] };
  }
  const topicHit = TOPIC_KEYWORDS.find(([, keywords]) =>
    keywords.some((keyword) => containsPhrase(padded, keyword)),
  );
  if (
    (topicHit === undefined || RING_SEARCH_TOPICS.has(topicHit[0])) &&
    matchesAny(normalized, RECOMMEND_PATTERNS)
  ) {
    return {
      ...base,
      intents: [{ name: 'recommend_ring', confidence: 0.75 }],
      slots: {
        ...emptySlots(),
        topic: topicHit?.[0] ?? null,
        occasion: firstKey(padded, OCCASION_KEYWORDS),
        recipient: firstKey(padded, RECIPIENT_KEYWORDS),
        budget_vnd: readBudget(normalized),
      },
    };
  }
  if (topicHit !== undefined) {
    return {
      ...base,
      intents: [{ name: 'knowledge_question', confidence: 0.75 }],
      slots: { ...emptySlots(), topic: topicHit[0] },
    };
  }
  if (
    words.length > 0 &&
    words.length <= 4 &&
    GREETING_WORDS.some((greeting) => padded.startsWith(` ${greeting} `))
  ) {
    return { ...base, intents: [{ name: 'greeting', confidence: 0.9 }] };
  }
  return { ...base, intents: [] };
}
