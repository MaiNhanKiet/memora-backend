import type { AiActionCode, AiLanguage } from '@app/contracts';

export const INTENT_NAMES = [
  'recommend_ring',
  'knowledge_question',
  'price_question',
  'after_sales_issue',
  'order_status',
  'claim_status',
  'availability_check',
  'human_handoff',
  'greeting',
  'out_of_scope',
] as const;
export type IntentName = (typeof INTENT_NAMES)[number];

/** `general_question` is never an LLM label: only the keyword fallback assigns it. */
export type RoutedIntent = IntentName | 'general_question';

export const TOPICS = [
  'materials',
  'gemstones',
  'ring_styles',
  'couple_rings',
  'size',
  'personalization',
  'privacy_consent',
  'digital_memory',
  'order_process',
  'payment',
  'cancellation',
  'production_time',
  'fulfillment',
  'warranty',
  'maintenance_plan',
  'returns',
  'care',
  'account',
  'store_info',
  'other',
] as const;
export type Topic = (typeof TOPICS)[number];

export const SLOT_KEYS = [
  'occasion',
  'recipient',
  'budget_vnd',
  'material',
  'gemstone',
  'style',
  'quantity',
  'personalization',
  'ring_size',
  'deadline',
  'topic',
  'product_ref',
  'order_ref',
  'issue_type',
] as const;
export type SlotKey = (typeof SLOT_KEYS)[number];

export interface BudgetVnd {
  min: number | null;
  max: number | null;
}

/** The 14 slots of /v1/analyze. A missing value is `null`. */
export interface Slots {
  occasion: string | null;
  recipient: string | null;
  budget_vnd: BudgetVnd | null;
  material: string[] | null;
  gemstone: string[] | null;
  style: string[] | null;
  quantity: 1 | 2 | null;
  personalization: string | null;
  ring_size: string | null;
  deadline: string | null;
  topic: Topic | null;
  product_ref: string | null;
  order_ref: string | null;
  issue_type: string | null;
}

/** Merged need profile kept in `metadata.profile` of the messages. Never personal data. */
export type NeedProfile = Partial<Omit<Slots, 'topic' | 'order_ref'>>;

export interface Flags {
  sensitive_data: boolean;
  action_request: boolean;
  prompt_injection: boolean;
  complaint: boolean;
}

export interface IntentScore {
  name: IntentName;
  confidence: number;
}

export interface AnalysisResult {
  intents: IntentScore[];
  slots: Slots;
  missingSlots: string[];
  clarifyingQuestion: string | null;
  flags: Flags;
  unmatched: string[];
  /**
   * Appearance or lifestyle the customer volunteered for styling advice ("da ngăm").
   * Per turn only: never merged into the profile or stored with the message.
   */
  personalTraits: string[];
  language: AiLanguage;
  /** True when the result came from the keyword rules, not from /v1/analyze. */
  fallback: boolean;
}

export type QueryMode = 'naive' | 'mix';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type TemplateKey =
  | 'greeting'
  | 'out_of_scope'
  | 'low_confidence'
  | 'prompt_injection'
  | 'action_request'
  | 'sensitive_data'
  | 'order_status'
  | 'claim_status'
  | 'availability_check'
  | 'human_handoff';

/** One answered part of a turn. Parts are answered in order, primary first. */
export type RoutePart =
  | { kind: 'TEMPLATE'; intent: RoutedIntent; template: TemplateKey }
  | { kind: 'KNOWLEDGE'; intent: RoutedIntent };

export interface RouteDecision {
  primaryIntent: RoutedIntent;
  confidence: number;
  topic: Topic | null;
  flags: Flags;
  parts: RoutePart[];
  /** Confidence 0.4-0.7: answer with K and ask the user to confirm. */
  confirm: boolean;
  /** Prefix the answer with an apology (complaint flag). */
  apologise: boolean;
  /** Append the reminder not to send personal data (NFR-S-01). */
  sensitiveReminder: boolean;
  queryMode: QueryMode;
  actionCodes: AiActionCode[];
  /** Follow-up questions, at most 2. */
  clarifyingQuestions: string[];
}

/** What a customer may open: see `linkFor` of the routing policy. */
export type Audience = 'ACCOUNT' | 'VERIFIED_GUEST' | 'ANONYMOUS';

/** `userId` is `users.id`, also of a guest who proved a phone or email. */
export type ConversationOwner =
  | { kind: 'USER'; userId: string }
  | { kind: 'GUEST_SESSION'; guestSessionId: string };

export function ownerKey(owner: ConversationOwner): string {
  return owner.kind === 'USER'
    ? `u:${owner.userId}`
    : `g:${owner.guestSessionId}`;
}
