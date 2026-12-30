import type { AiActionCode, AiLanguage } from '@app/contracts';
import { defaultClarifyingQuestion } from './consultation-templates';
import type {
  AnalysisResult,
  Audience,
  IntentName,
  IntentScore,
  NeedProfile,
  QueryMode,
  RouteDecision,
  RoutePart,
  RoutedIntent,
  TemplateKey,
  Topic,
} from './consultation.types';
import { hasBudget } from './need-profile';

export const HIGH_CONFIDENCE = 0.7;
export const LOW_CONFIDENCE = 0.4;
const MAX_ACTIONS = 3;
const MAX_QUESTIONS = 2;
const MAX_QUESTION_LENGTH = 300;

/** Factual policy topics use the vector-only mode; advice and comparison use `mix`. */
const POLICY_TOPICS: ReadonlySet<Topic> = new Set<Topic>([
  'privacy_consent',
  'order_process',
  'payment',
  'cancellation',
  'production_time',
  'fulfillment',
  'warranty',
  'maintenance_plan',
  'returns',
  'account',
  'store_info',
  'size',
]);

const ORDER_TOPICS: ReadonlySet<Topic> = new Set<Topic>([
  'order_process',
  'payment',
  'cancellation',
  'production_time',
  'fulfillment',
]);

const AFTER_SALES_TOPICS: ReadonlySet<Topic> = new Set<Topic>([
  'warranty',
  'maintenance_plan',
  'returns',
  'care',
]);

const CATALOG_TOPICS: ReadonlySet<Topic> = new Set<Topic>([
  'materials',
  'gemstones',
  'ring_styles',
  'couple_rings',
]);

const TEMPLATE_INTENTS: Partial<Record<RoutedIntent, TemplateKey>> = {
  greeting: 'greeting',
  out_of_scope: 'out_of_scope',
  order_status: 'order_status',
  claim_status: 'claim_status',
  availability_check: 'availability_check',
  human_handoff: 'human_handoff',
};

export interface RoutingInput {
  analysis: AnalysisResult;
  /** Profile after merging this turn's slots. */
  profile: NeedProfile;
  audience: Audience;
  language: AiLanguage;
}

function partFor(name: RoutedIntent): RoutePart {
  const template = TEMPLATE_INTENTS[name];
  return template === undefined
    ? { kind: 'KNOWLEDGE', intent: name }
    : { kind: 'TEMPLATE', intent: name, template };
}

/**
 * The link, or the way to it for somebody who may not open it. A guest who proved a phone or email
 * sees their orders and claims; the design studio and a new claim need an account (MF01 step 02,
 * MF04 step 01).
 */
function linkFor(code: AiActionCode, audience: Audience): AiActionCode {
  switch (code) {
    case 'VIEW_ORDERS':
    case 'VIEW_CLAIMS':
      return audience === 'ANONYMOUS' ? 'SIGN_IN' : code;
    case 'CONFIGURE_RING':
    case 'CREATE_AFTER_SALES_CLAIM':
      return audience === 'ACCOUNT' ? code : 'SIGN_IN';
    default:
      return code;
  }
}

/** Where a price or size is chosen: a guest buys a Preset ring from the catalog, without the studio. */
function chooseRing(audience: Audience): AiActionCode {
  return audience === 'ACCOUNT' ? 'CONFIGURE_RING' : 'BROWSE_CATALOG';
}

function topicActions(topic: Topic | null, audience: Audience): AiActionCode[] {
  if (topic === null) {
    return [];
  }
  if (CATALOG_TOPICS.has(topic)) {
    return ['BROWSE_CATALOG'];
  }
  if (topic === 'size') {
    return [chooseRing(audience)];
  }
  if (topic === 'personalization') {
    return ['CONFIGURE_RING'];
  }
  if (topic === 'store_info') {
    return ['CONTACT_STORE'];
  }
  if (topic === 'account') {
    return audience === 'ACCOUNT' ? [] : ['SIGN_IN'];
  }
  if (ORDER_TOPICS.has(topic)) {
    return audience === 'ANONYMOUS' ? [] : ['VIEW_ORDERS'];
  }
  if (AFTER_SALES_TOPICS.has(topic)) {
    return audience === 'ACCOUNT'
      ? ['CREATE_AFTER_SALES_CLAIM']
      : ['CONTACT_STORE'];
  }
  return [];
}

/** Links offered for one intent, before `linkFor`. */
function actionsFor(
  intent: RoutedIntent,
  topic: Topic | null,
  audience: Audience,
): AiActionCode[] {
  switch (intent) {
    case 'recommend_ring':
      return ['BROWSE_CATALOG', 'CONFIGURE_RING'];
    case 'price_question':
      return [chooseRing(audience)];
    case 'after_sales_issue':
      return ['CREATE_AFTER_SALES_CLAIM', 'CONTACT_STORE'];
    case 'order_status':
      return ['VIEW_ORDERS'];
    case 'claim_status':
      return ['VIEW_CLAIMS'];
    case 'availability_check':
      return ['BROWSE_CATALOG', 'CONTACT_STORE'];
    case 'human_handoff':
      return ['CONTACT_STORE'];
    case 'knowledge_question':
      return topicActions(topic, audience);
    default:
      return [];
  }
}

function uniqueActions(
  codes: AiActionCode[],
  audience: Audience,
): AiActionCode[] {
  const links = codes.map((code) => linkFor(code, audience));
  return [...new Set(links)].slice(0, MAX_ACTIONS);
}

/** At most 2 questions, so a long model text cannot interrogate the user. */
export function limitQuestions(text: string): string[] {
  const questions = (text.match(/[^?]+\?/g) ?? [text])
    .map((question) => question.trim())
    .filter((question) => question !== '');
  return questions
    .slice(0, MAX_QUESTIONS)
    .map((question) => question.slice(0, MAX_QUESTION_LENGTH));
}

function lacksMinimumSlots(
  intent: RoutedIntent,
  profile: NeedProfile,
): boolean {
  switch (intent) {
    case 'recommend_ring':
      return profile.occasion === undefined && !hasBudget(profile);
    case 'price_question':
      return profile.product_ref === undefined;
    case 'after_sales_issue':
      return profile.issue_type === undefined;
    default:
      return false;
  }
}

function clarifyingQuestionsFor(
  parts: RoutePart[],
  input: RoutingInput,
): string[] {
  const needing = parts.find(
    (part) =>
      part.kind === 'KNOWLEDGE' &&
      lacksMinimumSlots(part.intent, input.profile),
  );
  if (needing === undefined) {
    return [];
  }
  const fromModel = input.analysis.clarifyingQuestion?.trim();
  const text =
    fromModel !== undefined && fromModel !== ''
      ? fromModel
      : defaultClarifyingQuestion(needing.intent, input.language);
  return text === null ? [] : limitQuestions(text);
}

function queryModeFor(intent: RoutedIntent, topic: Topic | null): QueryMode {
  if (intent === 'price_question') {
    return 'naive';
  }
  if (intent === 'knowledge_question' && topic !== null) {
    return POLICY_TOPICS.has(topic) ? 'naive' : 'mix';
  }
  return 'mix';
}

function guardTemplate(analysis: AnalysisResult): TemplateKey | null {
  const { flags } = analysis;
  if (flags.prompt_injection) {
    return 'prompt_injection';
  }
  if (flags.action_request) {
    return 'action_request';
  }
  return flags.sensitive_data ? 'sensitive_data' : null;
}

/**
 * AI-INT routing policy (D-AI-09, items 1-8). Pure: the LLM only reads the message,
 * this function decides the route. Phase 1: S intents are link-only, no candidates.
 */
export function decideRoute(input: RoutingInput): RouteDecision {
  const { analysis, audience } = input;
  const { flags } = analysis;
  const topic = analysis.slots.topic;
  const scored = analysis.intents.slice(0, 2);
  const primary: IntentScore | undefined = scored[0];
  const primaryIntent: RoutedIntent = primary?.name ?? 'general_question';

  const base = {
    primaryIntent,
    confidence: primary?.confidence ?? 0,
    topic,
    flags,
    confirm: false,
    apologise: flags.complaint,
    sensitiveReminder: false,
    queryMode: 'mix' as QueryMode,
    clarifyingQuestions: [] as string[],
  };
  const complaintActions: AiActionCode[] = flags.complaint
    ? ['CREATE_AFTER_SALES_CLAIM', 'CONTACT_STORE']
    : [];

  // 1. Flags first: guard answers, never a model answer.
  const guard = guardTemplate(analysis);
  if (guard !== null) {
    const refusalActions: AiActionCode[] = flags.action_request
      ? [chooseRing(audience), 'CONTACT_STORE', 'VIEW_ORDERS']
      : [];
    return {
      ...base,
      parts: [{ kind: 'TEMPLATE', intent: primaryIntent, template: guard }],
      sensitiveReminder: flags.sensitive_data && guard !== 'sensitive_data',
      actionCodes: uniqueActions(
        [...refusalActions, ...complaintActions],
        audience,
      ),
    };
  }

  // Keyword fallback with no match: answer from the knowledge base, no extra link.
  if (primary === undefined) {
    return {
      ...base,
      parts: [{ kind: 'KNOWLEDGE', intent: 'general_question' }],
      actionCodes: uniqueActions(complaintActions, audience),
    };
  }

  // 3. Below 0.4, or out of scope on its own: template with suggested topics.
  const eligible = scored.filter((item) => item.confidence >= LOW_CONFIDENCE);
  const substantive = eligible.filter((item) => item.name !== 'out_of_scope');
  if (substantive.length === 0) {
    const confident = primary.confidence >= LOW_CONFIDENCE;
    const template: TemplateKey =
      confident && primary.name === 'out_of_scope'
        ? 'out_of_scope'
        : confident && primary.name === 'greeting'
          ? 'greeting'
          : 'low_confidence';
    return {
      ...base,
      parts: [{ kind: 'TEMPLATE', intent: primaryIntent, template }],
      actionCodes: uniqueActions(complaintActions, audience),
    };
  }

  // 4. Primary first; two intents in one message are both answered.
  const confirm = primary.confidence < HIGH_CONFIDENCE;
  const parts: RoutePart[] = [];
  const seen = new Set<IntentName>();
  for (const item of substantive) {
    if (seen.has(item.name)) {
      continue;
    }
    seen.add(item.name);
    const part = partFor(item.name);
    // 0.4-0.7: answer with K and ask to confirm instead of a canned link-only reply.
    const demote =
      confirm &&
      item === primary &&
      part.kind === 'TEMPLATE' &&
      item.name !== 'greeting';
    parts.push(demote ? { kind: 'KNOWLEDGE', intent: item.name } : part);
  }

  const knowledgeIntent =
    parts.find((part) => part.kind === 'KNOWLEDGE')?.intent ?? primaryIntent;
  return {
    ...base,
    primaryIntent: parts[0]?.intent ?? primaryIntent,
    parts,
    confirm,
    queryMode: queryModeFor(knowledgeIntent, topic),
    actionCodes: uniqueActions(
      [
        ...parts.flatMap((part) => actionsFor(part.intent, topic, audience)),
        ...complaintActions,
      ],
      audience,
    ),
    // A confirmation already asks the user something: skip the follow-up question.
    clarifyingQuestions: confirm ? [] : clarifyingQuestionsFor(parts, input),
  };
}
