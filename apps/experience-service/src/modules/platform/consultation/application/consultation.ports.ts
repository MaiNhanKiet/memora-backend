import type {
  AiLanguage,
  RingNameStatus,
  StoreQuestionStatus,
} from '@app/contracts';
import type {
  AnalysisResult,
  ConversationOwner,
  HistoryTurn,
  NeedProfile,
  QueryMode,
} from '../domain/consultation.types';
import type { MessageMetadata } from '../domain/message-metadata';

/** A conversation of the list. */
export interface ConversationRecord {
  id: string;
  title: string;
  startedAt: Date;
  lastMessageAt: Date;
}

export interface MessageRecord {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  /** Raw `metadata`; read with `readMessageMetadata`. */
  metadata: unknown;
  createdAt: Date;
}

export interface PageCursor {
  at: Date;
  id: string;
}

export interface StoredMessage {
  content: string;
  metadata: MessageMetadata;
}

export interface SaveTurnInput {
  conversationId: string;
  /** For a conversation without an owner in its messages. Null: an anonymous guest. */
  userId: string | null;
  question: StoredMessage;
  /** Absent when the turn failed: only the question is kept (D-AI-08). */
  answer?: StoredMessage;
}

export interface SavedTurn {
  questionId: string;
  askedAt: Date;
  assistantMessageId?: string;
}

/** `platform.chat_messages`: a conversation is the messages with one `conversation_id`. */
export abstract class ConsultationRepository {
  /** Null: no message. `userId` null: a guest session owns it, and only Redis knows which. */
  abstract findOwner(
    conversationId: string,
  ): Promise<{ userId: string | null } | null>;
  /** `metadata.profile` of the newest message that has one. */
  abstract findProfile(conversationId: string): Promise<unknown>;
  /** The last `limit` messages, oldest first. */
  abstract listRecentMessages(
    conversationId: string,
    limit: number,
  ): Promise<MessageRecord[]>;
  /** The owner that the messages have already wins. Null: this user does not exist any more. */
  abstract saveTurn(input: SaveTurnInput): Promise<SavedTurn | null>;
  /** Oldest first. */
  abstract listMessages(
    conversationId: string,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<MessageRecord[]>;
  /** Newest first. An anonymous guest has the conversations that Redis names. */
  abstract listConversations(
    owner: { userId: string } | { guestConversationIds: string[] },
    cursor: PageCursor | null,
    limit: number,
  ): Promise<ConversationRecord[]>;
  /** Messages without an owner get this one. Returns the number of conversations. */
  abstract giveToUser(
    conversationIds: string[],
    userId: string,
  ): Promise<number>;
}

export interface StoreQuestionRecord {
  id: string;
  conversationId: string;
  customerUserId: string;
  question: string;
  status: StoreQuestionStatus;
  askedAt: Date;
  answer: { text: string; byUserId: string; at: Date } | null;
}

/** The questions for the store among the messages. */
export abstract class StoreQuestions {
  /** WAITING: who waits longest first. ANSWERED: newest answer first. */
  abstract list(
    status: StoreQuestionStatus,
    page: number,
    limit: number,
  ): Promise<{ items: StoreQuestionRecord[]; total: number }>;
  abstract find(questionId: string): Promise<StoreQuestionRecord | null>;
  /** What was said before the question: the last `limit` messages, oldest first. */
  abstract earlierMessages(
    questionId: string,
    limit: number,
  ): Promise<Pick<MessageRecord, 'role' | 'content' | 'createdAt'>[]>;
  /** False: it has an answer, or there is no such question. */
  abstract answer(
    questionId: string,
    text: string,
    staffUserId: string,
  ): Promise<boolean>;
}

export interface NewConversation {
  owner: ConversationOwner;
  /** Given by the customer; it moves into the first message. */
  title?: string;
}

/**
 * Who owns a conversation that has no message, or only messages of an anonymous guest. The
 * database has no place for that, so it is in Redis. Every call answers 503 while Redis is away.
 */
export abstract class ConversationOwners {
  abstract remember(
    conversationId: string,
    conversation: NewConversation,
  ): Promise<void>;
  abstract find(conversationId: string): Promise<NewConversation | null>;
  /** The conversations that still belong to the session. */
  abstract ofGuest(guestSessionId: string): Promise<string[]>;
  /**
   * Gives the conversations of the session to the user. Of two users only the first gets one.
   * Answers all that this user got from the session until `forgetGuest`.
   */
  abstract claim(guestSessionId: string, userId: string): Promise<string[]>;
  abstract forgetGuest(
    guestSessionId: string,
    conversationIds: string[],
  ): Promise<void>;
}

export interface CitedDocument {
  documentId: string;
  title: string;
}

/** The knowledge documents behind an answer. */
export abstract class KnowledgeSources {
  /**
   * The documents an answer cites, or null when it may not be shown (PLA-07): one of them is not
   * ACTIVE, or it cites none while the index still has a document that was switched off.
   */
  abstract check(filePaths: string[]): Promise<CitedDocument[] | null>;
  /** Also of documents that are not ACTIVE any more. */
  abstract titles(documentIds: string[]): Promise<Map<string, string>>;
}

export interface AnalyzeInput {
  message: string;
  history: HistoryTurn[];
  profile: NeedProfile;
  language: AiLanguage;
  /** Choices of the rings on sale; the model may only use these values. Absent = free values. */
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
  /** TEXT, SOUNDWAVE or FINGERPRINT; absent = no requirement. */
  engravingType?: string;
  /** A ring the customer named, or the id the FE sent. At most one. */
  ringName?: string;
  templateId?: string;
  limit: number;
  timeoutMs: number;
}

/** A ring suggested in the chat, with the "price from" of the catalog page. */
export interface ProductCandidateRecord {
  templateId: string;
  code: string;
  name: string;
  priceFromVnd: number;
  priceFromVariantId: string;
  inStock: boolean;
  /** Matching materials with their own "price from", cheapest first. At least one. */
  materialPrices: Array<{ name: string; family: string; priceFromVnd: number }>;
  engravingTypes: string[];
  /** Stone types offered with the template (uppercase). */
  gemstoneTypes: string[];
}

export interface ProductSearchResult {
  /** Suggestions are in stock; a ring that was named may be sold out. */
  candidates: ProductCandidateRecord[];
  /** Rings that fit but are sold out. */
  soldOutCount: number;
  /** Only when a ring was named; '' otherwise. */
  nameStatus: RingNameStatus | '';
}

/**
 * Commerce catalog for the chat. Implementations never throw: they return undefined when Commerce
 * is not configured or fails, so the chat still answers from the documents.
 */
export abstract class ProductCatalog {
  abstract options(): Promise<CatalogOptions | undefined>;
  abstract search(
    input: ProductSearchInput,
  ): Promise<ProductSearchResult | undefined>;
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
  /** Counts one message. Over a limit: the seconds until the owner can write again, otherwise 0. */
  abstract consume(ownerKey: string): Promise<number>;
}
