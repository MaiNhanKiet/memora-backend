import type { AiActionCode, AiLanguage } from '@app/contracts';
import { defaultClarifyingQuestion } from './consultation-templates';
import type {
  AnalysisResult,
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
  /** Anonymous guest session: a link that needs a login becomes SIGN_IN. */
  isGuest: boolean;
  language: AiLanguage;
}

function partFor(name: RoutedIntent): RoutePart {
  const template = TEMPLATE_INTENTS[name];
  return template === undefined
    ? { kind: 'KNOWLEDGE', intent: name }
    : { kind: 'TEMPLATE', intent: name, template };
}

function loginAction(isGuest: boolean, code: AiActionCode): AiActionCode[] {
  return isGuest ? ['SIGN_IN'] : [code];
}

function topicActions(topic: Topic | null, isGuest: boolean): AiActionCode[] {
  if (topic === null) {
    return [];
  }
  if (CATALOG_TOPICS.has(topic)) {
    return ['BROWSE_CATALOG'];
  }
  if (topic === 'size' || topic === 'personalization') {
    return ['CONFIGURE_RING'];
  }
  if (topic === 'store_info') {
    return ['CONTACT_STORE'];
  }
  if (topic === 'account') {
    return isGuest ? ['SIGN_IN'] : [];
  }
  if (ORDER_TOPICS.has(topic)) {
    return isGuest ? [] : ['VIEW_ORDERS'];
  }
  if (AFTER_SALES_TOPICS.has(topic)) {
    return isGuest ? ['CONTACT_STORE'] : ['CREATE_AFTER_SALES_CLAIM'];
  }
  return [];
}

/** Links offered for one intent. Guests never get a link that needs a login. */
function actionsFor(
  intent: RoutedIntent,
  topic: Topic | null,
  isGuest: boolean,
): AiActionCode[] {
  switch (intent) {
    case 'recommend_ring':
      return ['BROWSE_CATALOG', 'CONFIGURE_RING'];
    case 'price_question':
      return ['CONFIGURE_RING'];
    case 'after_sales_issue':
      return [
        ...loginAction(isGuest, 'CREATE_AFTER_SALES_CLAIM'),
        'CONTACT_STORE',
      ];
    case 'order_status':
      return loginAction(isGuest, 'VIEW_ORDERS');
    case 'claim_status':
      return loginAction(isGuest, 'VIEW_CLAIMS');
    case 'availability_check':
      return ['BROWSE_CATALOG', 'CONTACT_STORE'];
    case 'human_handoff':
      return ['CONTACT_STORE'];
    case 'knowledge_question':
      return topicActions(topic, isGuest);
    default:
      return [];
  }
}

function uniqueActions(codes: AiActionCode[]): AiActionCode[] {
  return [...new Set(codes)].slice(0, MAX_ACTIONS);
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
  const { analysis, isGuest } = input;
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
    ? [...loginAction(isGuest, 'CREATE_AFTER_SALES_CLAIM'), 'CONTACT_STORE']
    : [];

  // 1. Flags first: guard answers, never a model answer.
  const guard = guardTemplate(analysis);
  if (guard !== null) {
    const refusalActions: AiActionCode[] = flags.action_request
      ? [
          'CONFIGURE_RING',
          'CONTACT_STORE',
          ...loginAction(isGuest, 'VIEW_ORDERS'),
        ]
      : [];
    return {
      ...base,
      parts: [{ kind: 'TEMPLATE', intent: primaryIntent, template: guard }],
      sensitiveReminder: flags.sensitive_data && guard !== 'sensitive_data',
      actionCodes: uniqueActions([...refusalActions, ...complaintActions]),
    };
  }

  // Keyword fallback with no match: answer from the knowledge base, no extra link.
  if (primary === undefined) {
    return {
      ...base,
      parts: [{ kind: 'KNOWLEDGE', intent: 'general_question' }],
      actionCodes: uniqueActions(complaintActions),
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
      actionCodes: uniqueActions(complaintActions),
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
    actionCodes: uniqueActions([
      ...parts.flatMap((part) => actionsFor(part.intent, topic, isGuest)),
      ...complaintActions,
    ]),
    // A confirmation already asks the user something: skip the follow-up question.
    clarifyingQuestions: confirm ? [] : clarifyingQuestionsFor(parts, input),
  };
}
