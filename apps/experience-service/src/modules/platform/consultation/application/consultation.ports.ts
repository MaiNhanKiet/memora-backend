import type { AiLanguage } from '@app/contracts';
import type {
  AnalysisResult,
  ConversationOwner,
  HistoryTurn,
  NeedProfile,
  QueryMode,
} from '../domain/consultation.types';

export interface ConversationRecord {
  id: string;
  title: string | null;
  status: string;
  /** Raw `context_json`; read with `readNeedProfile`. */
  context: unknown;
  startedAt: Date;
  lastMessageAt: Date | null;
}

export interface MessageRecord {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  /** True for a user message stored after a Python failure (D-AI-08). */
  failed: boolean;
  /** Assistant follow-up question, stored apart from `content`; null when none. */
  clarifyingQuestion: string | null;
  /** Raw `retrieval_trace_json`; read with `readTraceReferences`. */
  retrievalTrace: unknown;
  createdAt: Date;
}

export interface PageCursor {
  at: Date;
  id: string;
}

export interface SaveTurnInput {
  conversationId: string;
  user: { content: string; structuredContext: Record<string, unknown> };
  /** Absent when the turn failed: only the question is kept (D-AI-08). */
  assistant?: {
    content: string;
    structuredContext: Record<string, unknown>;
    retrievalQuery: string | null;
    retrievalTrace: Record<string, unknown>;
    modelName: string | null;
  };
  profile: NeedProfile;
}

/** Persistence port, implemented with Prisma in infrastructure. */
export abstract class ConsultationRepository {
  abstract createConversation(
    owner: ConversationOwner,
    title: string | null,
  ): Promise<ConversationRecord>;
  /** Returns null for a missing conversation and for another owner's one. */
  abstract findOwnedConversation(
    id: string,
    owner: ConversationOwner,
  ): Promise<ConversationRecord | null>;
  /** The last `limit` messages, oldest first. */
  abstract listRecentMessages(
    conversationId: string,
    limit: number,
  ): Promise<MessageRecord[]>;
  abstract saveTurn(
    input: SaveTurnInput,
  ): Promise<{ assistantMessageId?: string }>;
  abstract listMessages(
    conversationId: string,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<MessageRecord[]>;
  /** The owner's conversations (user or guest session), newest first. */
  abstract listConversations(
    owner: ConversationOwner,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<ConversationRecord[]>;
  /**
   * AI-005: moves every conversation still owned by the guest session to the user, in one
   * statement. Returns how many moved (0 when none are left).
   */
  abstract claimGuestConversations(
    guestSessionId: string,
    userId: string,
  ): Promise<number>;
}

export interface AnalyzeInput {
  message: string;
  history: HistoryTurn[];
  profile: NeedProfile;
  language: AiLanguage;
  /** ACTIVE catalog options; the model may only use these values. Absent = free values. */
  catalog?: CatalogOptions;
}

/** Lowercase material families (silver, gold, ...) and stone types (sapphire, ...). */
export interface CatalogOptions {
  materials: string[];
  gemstones: string[];
}

export interface ProductSearchInput {
  budgetMaxVnd?: number;
  /** Uppercase material families. Empty = any. */
  materialFamilies: string[];
  /** Uppercase stone types. Empty = any. */
  gemstoneTypes: string[];
  /** FINGERPRINT or SOUNDWAVE; absent = no requirement. */
  personalizationPackage?: string;
  /** A template the customer named, or the id the FE sent. At most one. */
  templateRef?: string;
  templateId?: string;
  limit: number;
  timeoutMs: number;
}

/** A template suggested in the chat (D-AI-02 phase 2). Price is an estimate (BR09). */
export interface ProductCandidateRecord {
  templateId: string;
  code: string;
  name: string;
  priceFromVnd: number;
  currency: string;
  priceFromVariantId: string;
  priceFromMaterial: string;
  materials: string[];
  personalizationPackages: string[];
  /** Stock snapshot from Commerce; '' when unknown. Never a promise or a hold. */
  availability: 'READY' | 'MADE_TO_ORDER' | '';
  /** Matching materials with their own "price from", cheapest first. */
  materialPrices: Array<{ name: string; family: string; priceFromVnd: number }>;
  /** Stone types offered with the template (uppercase). */
  gemstoneTypes: string[];
}

export type TemplateRefStatus =
  'MATCHED' | 'AMBIGUOUS' | 'NOT_SOLD' | 'NOT_FOUND';

export interface ProductSearchResult {
  candidates: ProductCandidateRecord[];
  /** Only with a template reference; '' otherwise. */
  refStatus: TemplateRefStatus | '';
}

/**
 * Commerce catalog for the chat. Implementations never throw: they return undefined / []
 * when Commerce is not configured or fails, so the chat still answers.
 */
export abstract class ProductCatalog {
  abstract options(): Promise<CatalogOptions | undefined>;
  abstract search(input: ProductSearchInput): Promise<ProductSearchResult>;
}

export type AnalyzeOutput = Omit<AnalysisResult, 'fallback'> & {
  latencyMs: number;
  model: string;
};

export interface QueryInput {
  question: string;
  history: HistoryTurn[];
  language: AiLanguage;
  mode: QueryMode;
  needProfile: NeedProfile;
  /** Per-turn traits for styling advice; empty when none. */
  personalTraits: string[];
  /** Sent for ring recommendations: the answer then returns `suggestedFilters` from it. */
  catalog?: CatalogOptions;
  timeoutMs: number;
}

export interface QueryOutput {
  answer: string;
  answered: boolean;
  mode: string;
  references: Array<{ referenceId: string; filePath: string }>;
  latencyMs: number;
  model: string;
  /** Catalog options the knowledge recommends (subset of the request catalog); null = none. */
  suggestedFilters: CatalogOptions | null;
}

export type LightragFailureKind = 'UNAVAILABLE' | 'TIMEOUT';

/** Any LightRAG failure: down, 5xx, timeout or a malformed body. */
export class LightragError extends Error {
  constructor(
    readonly kind: LightragFailureKind,
    message: string,
  ) {
    super(message);
    this.name = 'LightragError';
  }
}

/** HTTP port to the Python memora-lightrag service. */
export abstract class LightragGateway {
  abstract analyze(input: AnalyzeInput): Promise<AnalyzeOutput>;
  abstract query(input: QueryInput): Promise<QueryOutput>;
}

/** Per-owner message quota (D-AI-05). Throws when the store is unreachable. */
export abstract class ConsultationRateLimiter {
  /** Counts one message; returns false when the owner is over a limit. */
  abstract tryConsume(ownerKey: string): Promise<boolean>;
}
