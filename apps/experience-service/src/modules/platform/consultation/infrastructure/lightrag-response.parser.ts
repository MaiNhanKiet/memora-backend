import { AI_LANGUAGES } from '@app/contracts';
import {
  LightragError,
  type AnalyzeOutput,
  type QueryOutput,
} from '../application/consultation.ports';
import {
  INTENT_NAMES,
  TOPICS,
  type BudgetVnd,
  type Flags,
  type IntentScore,
  type Slots,
} from '../domain/consultation.types';

const OCCASIONS = [
  'proposal',
  'wedding',
  'anniversary',
  'couple',
  'gift',
  'self',
  'other',
];
const RECIPIENTS = ['partner', 'spouse', 'self', 'family', 'friend', 'other'];
const PERSONALIZATIONS = ['NONE', 'FINGERPRINT', 'SOUNDWAVE', 'undecided'];
const ISSUE_TYPES = [
  'loose_stone',
  'scratch_dent',
  'tarnish',
  'wrong_size',
  'resize_wanted',
  'engraving_issue',
  'other',
];
const MAX_TEXT = 100;
const MAX_LIST = 10;
const MAX_QUESTION = 500;
const MAX_TRAITS = 5;

function malformed(what: string): never {
  throw new LightragError(
    'UNAVAILABLE',
    `Malformed LightRAG response: ${what}`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf(value: unknown, allowed: readonly string[]): string | null {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().slice(0, MAX_TEXT);
  return trimmed === '' ? null : trimmed;
}

function list(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const items = value
    .map(text)
    .filter((item): item is string => item !== null)
    .map((item) => item.toLowerCase())
    .slice(0, MAX_LIST);
  return items.length === 0 ? null : items;
}

function money(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function budget(value: unknown): BudgetVnd | null {
  if (!isRecord(value)) {
    return null;
  }
  const min = money(value.min);
  const max = money(value.max);
  return min === null && max === null ? null : { min, max };
}

/** Out-of-list values are dropped to null, never forced into a slot (F-11 AC3). */
function parseSlots(value: unknown): Slots {
  if (!isRecord(value)) {
    malformed('slots');
  }
  return {
    occasion: oneOf(value.occasion, OCCASIONS),
    recipient: oneOf(value.recipient, RECIPIENTS),
    budget_vnd: budget(value.budget_vnd),
    material: list(value.material),
    gemstone: list(value.gemstone),
    style: list(value.style),
    quantity:
      value.quantity === 1 || value.quantity === 2 ? value.quantity : null,
    personalization: oneOf(value.personalization, PERSONALIZATIONS),
    ring_size: text(value.ring_size),
    deadline: text(value.deadline),
    topic: oneOf(value.topic, TOPICS) as Slots['topic'],
    product_ref: text(value.product_ref),
    order_ref: text(value.order_ref),
    issue_type: oneOf(value.issue_type, ISSUE_TYPES),
  };
}

function parseFlags(value: unknown): Flags {
  if (!isRecord(value)) {
    malformed('flags');
  }
  const { sensitive_data, action_request, prompt_injection, complaint } = value;
  if (
    typeof sensitive_data !== 'boolean' ||
    typeof action_request !== 'boolean' ||
    typeof prompt_injection !== 'boolean' ||
    typeof complaint !== 'boolean'
  ) {
    malformed('flags');
  }
  return { sensitive_data, action_request, prompt_injection, complaint };
}

function parseIntents(value: unknown): IntentScore[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2) {
    malformed('intents');
  }
  return value.map((item): IntentScore => {
    if (!isRecord(item)) {
      malformed('intent');
    }
    const name = oneOf(item.name, INTENT_NAMES) as IntentScore['name'] | null;
    const confidence = item.confidence;
    if (
      name === null ||
      typeof confidence !== 'number' ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > 1
    ) {
      malformed('intent');
    }
    return { name, confidence };
  });
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.slice(0, MAX_TEXT))
        .slice(0, MAX_LIST)
    : [];
}

function parseLatency(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

/** Validates the `data` of POST /v1/analyze. Anything malformed is "unavailable". */
export function parseAnalyzeData(data: unknown): AnalyzeOutput {
  if (!isRecord(data)) {
    malformed('analyze data');
  }
  const clarifying =
    typeof data.clarifying_question === 'string'
      ? data.clarifying_question.trim().slice(0, MAX_QUESTION)
      : '';
  const language = AI_LANGUAGES.find((item) => item === data.language);
  return {
    intents: parseIntents(data.intents),
    slots: parseSlots(data.slots),
    missingSlots: strings(data.missing_slots),
    clarifyingQuestion: clarifying === '' ? null : clarifying,
    flags: parseFlags(data.flags),
    unmatched: strings(data.unmatched),
    personalTraits: strings(data.personal_traits).slice(0, MAX_TRAITS),
    language: language ?? 'vi',
    latencyMs: parseLatency(data.latencyMs),
    model: typeof data.model === 'string' ? data.model.slice(0, 100) : '',
  };
}

/** Validates the `data` of POST /v1/query. */
export function parseQueryData(data: unknown): QueryOutput {
  if (!isRecord(data)) {
    malformed('query data');
  }
  if (typeof data.answer !== 'string' || typeof data.answered !== 'boolean') {
    malformed('query answer');
  }
  const references = Array.isArray(data.references)
    ? data.references.flatMap((item) =>
        isRecord(item) && typeof item.filePath === 'string'
          ? [
              {
                referenceId:
                  typeof item.referenceId === 'string' ? item.referenceId : '',
                filePath: item.filePath,
              },
            ]
          : [],
      )
    : [];
  return {
    answer: data.answer,
    answered: data.answered,
    mode: typeof data.mode === 'string' ? data.mode : '',
    references,
    latencyMs: parseLatency(data.latencyMs),
    model: typeof data.model === 'string' ? data.model.slice(0, 100) : '',
    suggestedFilters: parseSuggestedFilters(data.suggestedFilters),
  };
}

/** Lowercase option lists; the caller still matches them against its own catalog. */
function parseSuggestedFilters(
  value: unknown,
): QueryOutput['suggestedFilters'] {
  if (!isRecord(value)) {
    return null;
  }
  return {
    materials: list(value.materials) ?? [],
    gemstones: list(value.gemstones) ?? [],
  };
}
