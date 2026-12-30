import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_CONSULTATION_TURN_BUDGET_MS } from '@app/config';
import { RpcException } from '@nestjs/microservices';
import { parseVerifiedActor, type ParsedVerifiedActor } from '@app/common';
import {
  AI_LANGUAGES,
  type ClaimGuestAiConversationsRequest,
  type ClaimGuestAiConversationsResponse,
  type AiAction,
  type AiActionCode,
  type AiLanguage,
  type AiMessageItem,
  type AskStoreRequest,
  type CreateAiConversationRequest,
  type CreateAiConversationResponse,
  type ListAiConversationsRequest,
  type ListAiConversationsResponse,
  type ListAiMessagesRequest,
  type ListAiMessagesResponse,
  type ProductCandidate,
  type RingNameStatus,
  type SendAiMessageRequest,
  type SendAiMessageResponse,
} from '@app/contracts';
import {
  apologyLine,
  actionLabel,
  confirmLine,
  alternativesLine,
  inStockLine,
  priceEstimateLine,
  refAmbiguousLine,
  refNotFoundLine,
  refNotSoldLine,
  stockNoteLine,
  templateDetailsLine,
  templateHasLine,
  templateLacksLine,
  whichTemplateQuestion,
  noAnswerLine,
  noProductsLine,
  productsLine,
  unavailableLine,
  renderTemplate,
  sensitiveReminderLine,
} from '../domain/consultation-templates';
import {
  ownerKey,
  type AnalysisResult,
  type Audience,
  type ConversationOwner,
  type HistoryTurn,
  type NeedProfile,
  type RouteDecision,
  type RoutePart,
} from '../domain/consultation.types';
import { analyzeWithKeywords, guessLanguage } from '../domain/keyword-fallback';
import { mergeNeedProfile, readNeedProfile } from '../domain/need-profile';
import {
  answerMetadata,
  failedQuestion,
  readMessageMetadata,
  storeQuestion,
} from '../domain/message-metadata';
import { decideRoute } from '../domain/routing-policy';
import { maskSensitiveData } from '../domain/sensitive-data-masker';
import {
  ConsultationRateLimiter,
  ConsultationRepository,
  ConversationOwners,
  KnowledgeSources,
  LightragError,
  LightragGateway,
  ProductCatalog,
  type CatalogOptions,
  type CitedDocument,
  type ProductCandidateRecord,
  type ProductSearchInput,
  type ProductSearchResult,
  type MessageRecord,
  type SavedTurn,
  type StoredMessage,
  type QueryOutput,
} from './consultation.ports';
import {
  consultationRateLimited,
  consultationTimeout,
  consultationUnavailable,
  conversationNotFound,
} from './consultation.errors';
import { decodeCursor, encodeCursor, normalizeLimit } from './page-cursor';

export const MAX_TITLE_LENGTH = 200;
export const MAX_QUESTION_LENGTH = 2000;
export const MIN_QUERY_TIMEOUT_MS = 5_000;
export const QUERY_HISTORY_LIMIT = 10;
export const ANALYZE_HISTORY_LIMIT = 5;
const MAX_HISTORY_CONTENT = 2000;

/**
 * The /v1/query client timeout is what is left of the turn budget, never below 5 s.
 * The budget is EXPERIENCE_CONSULTATION_TURN_BUDGET_MS (default 20 s, NFR-P-01).
 */
export function remainingQueryTimeoutMs(
  elapsedMs: number,
  budgetMs: number = DEFAULT_CONSULTATION_TURN_BUDGET_MS,
): number {
  return Math.max(MIN_QUERY_TIMEOUT_MS, budgetMs - Math.max(0, elapsedMs));
}

const ANSWERED_TEMPLATES: ReadonlySet<string> = new Set([
  'greeting',
  'order_status',
  'claim_status',
  'human_handoff',
]);

/** Intents answered with the Commerce catalog (D-AI-02 phase 2). */
const CATALOG_INTENTS: ReadonlySet<string> = new Set([
  'recommend_ring',
  'availability_check',
]);

/** Intents that are answered about one template when the customer names it. */
const TEMPLATE_REF_INTENTS: ReadonlySet<string> = new Set([
  ...CATALOG_INTENTS,
  'price_question',
  'knowledge_question',
  'general_question',
]);
const MAX_TEMPLATE_REF = 120;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A part that the catalog answers: a knowledge part of a catalog intent or the stock template. */
function isCatalogPart(part: RoutePart, withRef: boolean): boolean {
  const intents = withRef ? TEMPLATE_REF_INTENTS : CATALOG_INTENTS;
  return part.kind === 'KNOWLEDGE'
    ? intents.has(part.intent)
    : part.template === 'availability_check';
}

/** The FE template id: absent when empty, rejected when not a UUID. */
function readTemplateId(value: string | undefined): string | undefined {
  const id = (value ?? '').trim();
  if (id === '') {
    return undefined;
  }
  if (!UUID_PATTERN.test(id)) {
    throw new BadRequestException('templateId must be a UUID');
  }
  return id;
}

/** The template named in this turn; it is never kept in the profile (history carries it). */
function withoutProductRef(profile: NeedProfile): NeedProfile {
  const copy: NeedProfile = { ...profile };
  delete copy.product_ref;
  return copy;
}

@Injectable()
export class ConsultationService {
  private readonly logger = new Logger(ConsultationService.name);

  private readonly turnBudgetMs: number;

  constructor(
    private readonly repository: ConsultationRepository,
    private readonly owners: ConversationOwners,
    private readonly lightrag: LightragGateway,
    private readonly rateLimiter: ConsultationRateLimiter,
    private readonly products: ProductCatalog,
    private readonly sources: KnowledgeSources,
    config: ConfigService,
  ) {
    this.turnBudgetMs =
      config.get<number>('experience.consultationTurnBudgetMs') ??
      DEFAULT_CONSULTATION_TURN_BUDGET_MS;
  }

  /** AI-001. There is no row before the first message, so Redis keeps whose it is. */
  async createConversation(
    request: CreateAiConversationRequest,
  ): Promise<CreateAiConversationResponse> {
    const { owner } = readActor(request.actor);
    const title = (request.title ?? '').trim();
    if (title.length > MAX_TITLE_LENGTH) {
      throw new BadRequestException('Title is too long');
    }
    const conversationId = randomUUID();
    await this.owners.remember(conversationId, {
      owner,
      ...(title !== '' && { title: maskSensitiveData(title).text }),
    });
    return { conversationId, startedAt: new Date().toISOString() };
  }

  /** AI-002. */
  async sendMessage(
    request: SendAiMessageRequest,
  ): Promise<SendAiMessageResponse> {
    const { owner, audience } = readActor(request.actor);
    const conversation = await this.requireOwned(request.conversationId, owner);

    const rawQuestion = readQuestion(request.question);
    const requestedLanguage = readLanguage(request.language);
    const templateId = readTemplateId(request.templateId);

    await this.assertWithinRateLimit(owner);

    const startedAt = Date.now();
    const masked = maskQuestion(rawQuestion);
    const language = requestedLanguage ?? guessLanguage(masked.text);
    const history = toHistory(
      await this.repository.listRecentMessages(
        conversation.id,
        QUERY_HISTORY_LIMIT,
      ),
    );
    const storedProfile = withoutProductRef(
      readNeedProfile(await this.repository.findProfile(conversation.id)),
    );
    const catalog = await this.products.options();

    const analysis = await this.analyze({
      message: masked.text,
      history: history.slice(-ANALYZE_HISTORY_LIMIT),
      profile: storedProfile,
      language,
      sensitive: masked.sensitive,
      catalog,
    });
    const answerLanguage = requestedLanguage ?? analysis.language;
    const profile = mergeNeedProfile(storedProfile, analysis.slots);
    // A template named in this turn, or the one the FE sent from a product page.
    const refText =
      templateId === undefined
        ? (profile.product_ref ?? '').trim().slice(0, MAX_TEMPLATE_REF)
        : '';
    const templateRef =
      templateId !== undefined
        ? { templateId }
        : refText !== ''
          ? { ringName: refText }
          : undefined;
    const decision = decideRoute({
      analysis,
      // The FE template satisfies the "which ring?" minimum slot of price questions.
      profile:
        templateId === undefined
          ? profile
          : { ...profile, product_ref: templateId },
      audience,
      language: answerLanguage,
    });

    const needsKnowledge = decision.parts.some(
      (part) => part.kind === 'KNOWLEDGE',
    );
    // D-AI-02 phase 2: ring suggestions come from Commerce. With a knowledge query the search
    // waits for its advice (suggested filters, e.g. "da ngăm" -> gold); without one it starts now.
    const withRef = templateRef !== undefined;
    const searchesProducts = decision.parts.some((part) =>
      isCatalogPart(part, withRef),
    );
    // A named template needs no advice, so its lookup runs alongside the knowledge query.
    const earlyProducts =
      searchesProducts && (!needsKnowledge || withRef)
        ? this.findProducts(profile, startedAt, null, templateRef)
        : undefined;
    let query: QueryOutput | undefined;
    if (needsKnowledge) {
      try {
        query = await this.lightrag.query({
          question: masked.text,
          history,
          language: answerLanguage,
          mode: decision.queryMode,
          needProfile: profile,
          personalTraits: analysis.personalTraits,
          ...(searchesProducts && !withRef && catalog !== undefined
            ? { catalog }
            : {}),
          timeoutMs: remainingQueryTimeoutMs(
            Date.now() - startedAt,
            this.turnBudgetMs,
          ),
        });
      } catch (error: unknown) {
        const failure = toFailure(error);
        // LightRAG is down and the keyword fallback found a ring search: Commerce cards
        // still answer it, without the knowledge advice.
        const productsOnly =
          analysis.fallback &&
          searchesProducts &&
          catalog !== undefined &&
          failure.code === 'CONSULTATION_UNAVAILABLE';
        if (!productsOnly) {
          // D-AI-08: keep the (masked) question with an error flag, then fail.
          await this.saveTurn(conversation, owner, {
            question: {
              content: masked.text,
              metadata: failedQuestion({
                errorCode: failure.code,
                decision,
                analysis,
                profile: withoutProductRef(profile),
              }),
            },
          });
          throw failure.exception;
        }
        this.logger.warn(
          `Knowledge query unavailable, answering with products only: ${errorName(error)}`,
        );
      }
    }

    const found: FoundProducts = !searchesProducts
      ? NO_PRODUCTS
      : await (earlyProducts ??
          this.findProducts(
            profile,
            startedAt,
            query?.suggestedFilters ?? null,
          ));
    const candidates = found.candidates;
    // Last, so a document that was switched off during the turn is noticed.
    let references: CitedDocument[] = [];
    if (query !== undefined && query.answer.trim() !== '') {
      const cited = await this.sources.check(
        query.references.map(({ filePath }) => filePath),
      );
      if (cited === null) query = { ...query, answer: '', answered: false };
      else references = cited;
    }
    const catalogChecked =
      searchesProducts && catalog !== undefined && found.checked;
    const answered =
      isAnswered(decision.parts, query, catalogChecked) ||
      (catalogChecked && found.refStatus !== '');
    // Several templates match the name: ask which one (only in clarifyingQuestion).
    const clarifyingQuestion =
      found.refStatus === 'AMBIGUOUS'
        ? whichTemplateQuestion(answerLanguage)
        : decision.clarifyingQuestions.join(' ');
    // The follow-up question is returned only in `clarifyingQuestion`, never inside `answer`.
    const answer = composeAnswer(decision, query, answerLanguage, {
      searched: catalogChecked,
      count: candidates.length,
      soldOut: found.soldOutCount,
      adviceFallback: found.adviceFallback,
      refStatus: found.refStatus,
      refText,
      candidates,
      // Only what this message adds ("có bằng vàng không"): /v1/analyze also repeats the
      // options of earlier turns from the profile.
      requested: {
        materials: newlyAsked(analysis.slots.material, storedProfile.material),
        gemstones: newlyAsked(analysis.slots.gemstone, storedProfile.gemstone),
      },
      unavailable: searchesProducts
        ? unavailableOptions(analysis.unmatched, catalog, [
            ...analysis.personalTraits,
            refText,
          ])
        : [],
    });
    const actionCodes = pickActions(decision, answered);

    const { assistantMessageId } = await this.saveTurn(conversation, owner, {
      question: {
        content: masked.text,
        metadata: { masked: masked.sensitive },
      },
      answer: {
        content: answer,
        metadata: answerMetadata({
          decision,
          analysis,
          profile: withoutProductRef(profile),
          answered,
          language: answerLanguage,
          clarifyingQuestion,
          actionCodes,
          ringTemplateIds: candidates.map((ring) => ring.templateId),
          sourceDocumentIds: references.map(({ documentId }) => documentId),
          suggestedFilters: query?.suggestedFilters ?? null,
          ringName:
            found.refStatus === ''
              ? null
              : { status: found.refStatus, fromPage: templateId !== undefined },
          model: query?.model ?? null,
          latencyMs: Date.now() - startedAt,
        }),
      },
    });
    if (assistantMessageId === undefined) {
      throw new Error('Assistant message was not stored');
    }

    return {
      messageId: assistantMessageId,
      answer,
      answered,
      intent: decision.primaryIntent,
      clarifyingQuestion,
      actions: toActions(actionCodes, answerLanguage),
      references,
      productCandidates: candidates.map(toProductCandidate),
    };
  }

  /**
   * AI-006. Keeps a question for a Manager. No model gets it, and the assistant does not answer.
   * The Manager has to know who asks, so an anonymous guest signs in or proves a phone first.
   */
  async keepForStore({
    actor,
    conversationId,
    question,
  }: AskStoreRequest): Promise<{ text: string } & SavedTurn> {
    const { owner } = readActor(actor);
    if (owner.kind !== 'USER') {
      throw new ForbiddenException('A guest session cannot ask the store');
    }
    const conversation = await this.requireOwned(conversationId, owner);
    const { text, sensitive } = maskQuestion(readQuestion(question));
    await this.assertWithinRateLimit(owner);
    const saved = await this.saveTurn(conversation, owner, {
      question: { content: text, metadata: storeQuestion(sensitive) },
    });
    return { text, ...saved };
  }

  /**
   * The question and its answer in one step, for the owner the conversation has by now: somebody
   * may have signed in and claimed it while the answer was written.
   */
  private async saveTurn(
    conversation: OwnedConversation,
    actor: ConversationOwner,
    { question, answer }: { question: StoredMessage; answer?: StoredMessage },
  ): Promise<SavedTurn> {
    const { id, title } = conversation;
    const owner = await this.currentOwner(id, actor);
    const saved = await this.repository.saveTurn({
      conversationId: id,
      userId: owner.kind === 'USER' ? owner.userId : null,
      question:
        title === undefined
          ? question
          : { ...question, metadata: { ...question.metadata, title } },
      answer,
    });
    if (saved === null) throw conversationNotFound();
    if (owner.kind === 'GUEST_SESSION') {
      // A claim marks Redis before it moves the messages. When it came after the look above it may
      // have missed these two, but then this look sees it.
      const now = await this.currentOwner(id, owner);
      if (now.kind === 'USER') {
        await this.repository.giveToUser([id], now.userId);
      }
    }
    return saved;
  }

  private async currentOwner(
    conversationId: string,
    known: ConversationOwner,
  ): Promise<ConversationOwner> {
    if (known.kind === 'USER') return known;
    try {
      return (await this.owners.find(conversationId))?.owner ?? known;
    } catch {
      // The answer is paid for: keep it. The next turn or claim gives it its owner.
      this.logger.warn('Conversation owner could not be read again');
      return known;
    }
  }

  /**
   * Commerce search for the turn. The customer's own material / stone choice wins over the
   * knowledge advice; when the advice matches nothing, the plain search is shown instead as
   * alternatives. Never throws: `checked` is false when Commerce did not answer.
   */
  private async findProducts(
    profile: NeedProfile,
    startedAt: number,
    advice: CatalogOptions | null,
    templateRef?: { templateId: string } | { ringName: string },
  ): Promise<FoundProducts> {
    const remaining = (): number =>
      this.turnBudgetMs - (Date.now() - startedAt);
    if (templateRef !== undefined) {
      // Commerce resolves the template; when it is missing it returns suggestions.
      const named = await this.products.search({
        ...productSearchInput(profile, remaining(), null),
        ...templateRef,
      });
      return toFound(named);
    }
    const advised = productSearchInput(profile, remaining(), advice);
    const first = await this.products.search(advised);
    const plain = productSearchInput(profile, remaining(), null);
    if (
      first === undefined ||
      first.candidates.length > 0 ||
      sameFilters(advised, plain)
    ) {
      return toFound(first);
    }
    // Material and stone together matched nothing: keep the advised material, drop the stone.
    if (advice !== null && advice.gemstones.length > 0) {
      const materialOnly = productSearchInput(profile, remaining(), {
        materials: advice.materials,
        gemstones: [],
      });
      if (
        !sameFilters(materialOnly, advised) &&
        !sameFilters(materialOnly, plain)
      ) {
        const second = await this.products.search(materialOnly);
        if (second !== undefined && second.candidates.length > 0) {
          return toFound(second);
        }
      }
    }
    const alternatives = toFound(await this.products.search(plain));
    return {
      ...alternatives,
      adviceFallback: alternatives.candidates.length > 0,
    };
  }

  /** AI-003. */
  async listMessages(
    request: ListAiMessagesRequest,
  ): Promise<ListAiMessagesResponse> {
    const { owner, audience } = readActor(request.actor);
    const conversation = await this.requireOwned(request.conversationId, owner);
    const limit = normalizeLimit(request.limit);
    const rows = await this.repository.listMessages(
      conversation.id,
      decodeCursor(request.cursor),
      limit + 1,
    );
    const page = rows.slice(0, limit).map((row) => ({
      row,
      facts: readMessageMetadata(row.metadata),
    }));
    const titles = await this.sources.titles(
      page.flatMap(({ facts }) => facts.sourceDocumentIds),
    );
    const last = page.at(-1)?.row;
    return {
      items: page.map(({ row, facts }): AiMessageItem => ({
        id: row.id,
        role: row.role,
        content: row.content,
        clarifyingQuestion: facts.clarifyingQuestion ?? '',
        references: facts.sourceDocumentIds.flatMap((documentId) => {
          const title = titles.get(documentId);
          return title === undefined ? [] : [{ documentId, title }];
        }),
        ringTemplateIds: facts.ringTemplateIds,
        createdAt: row.createdAt.toISOString(),
        // Who has signed in since the answer needs no button for it.
        actions: toActions(
          facts.actionCodes.filter(
            (code) => code !== 'SIGN_IN' || audience !== 'ACCOUNT',
          ),
          facts.language,
        ),
        isFailed: facts.failed,
        storeQuestionStatus: facts.storeQuestionStatus,
        answersMessageId: facts.answersMessageId,
      })),
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodeCursor({ at: last.createdAt, id: last.id })
          : '',
    };
  }

  /** AI-004: newest first, only conversations with a message. */
  async listConversations(
    request: ListAiConversationsRequest,
  ): Promise<ListAiConversationsResponse> {
    const { owner } = readActor(request.actor);
    const limit = normalizeLimit(request.limit);
    const cursor = decodeCursor(request.cursor);
    const rows = await this.repository.listConversations(
      owner.kind === 'USER'
        ? { userId: owner.userId }
        : {
            guestConversationIds: await this.owners.ofGuest(
              owner.guestSessionId,
            ),
          },
      cursor,
      limit + 1,
    );
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        title: row.title,
        startedAt: row.startedAt.toISOString(),
        lastMessageAt: row.lastMessageAt.toISOString(),
      })),
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodeCursor({ at: last.startedAt, id: last.id })
          : '',
    };
  }

  /**
   * AI-005: an account or a guest who proved a phone or email takes over the conversations of the
   * anonymous session it chatted in. The Gateway sends the session id IAM returned for the guest
   * token; it is never chosen by the client. A second call finds nothing left to move.
   */
  async claimGuestConversations(
    request: ClaimGuestAiConversationsRequest,
  ): Promise<ClaimGuestAiConversationsResponse> {
    const { owner } = readActor(request.actor);
    if (owner.kind !== 'USER') {
      throw new ForbiddenException(
        'A guest session cannot claim conversations',
      );
    }
    const guestSessionId = request.guestSessionId ?? '';
    if (!UUID.test(guestSessionId)) {
      throw new BadRequestException('guestSessionId is required');
    }
    // Redis first: a turn that is being answered looks there for its owner, before and after it
    // saves. The session keeps the ids until the messages moved, so a failed claim can be repeated.
    const ids = await this.owners.claim(guestSessionId, owner.userId);
    const claimedCount = await this.repository.giveToUser(ids, owner.userId);
    await this.owners.forgetGuest(guestSessionId, ids);
    if (claimedCount > 0) {
      this.logger.log(`Guest conversations claimed: ${claimedCount}`);
    }
    return { claimedCount };
  }

  /** Somebody else's conversation and one that does not exist look the same (PLA-08). */
  private async requireOwned(
    conversationId: string,
    owner: ConversationOwner,
  ): Promise<OwnedConversation> {
    if (!UUID.test(conversationId ?? '')) {
      throw conversationNotFound();
    }
    const id = conversationId.toLowerCase();
    const stored = await this.repository.findOwner(id);
    if (stored !== null && stored.userId !== null) {
      if (owner.kind === 'USER' && owner.userId === stored.userId) {
        return { id };
      }
      throw conversationNotFound();
    }
    // Only an anonymous guest, or a conversation without a message, needs Redis.
    const known = await this.owners.find(id);
    if (known === null || !isSameOwner(known.owner, owner)) {
      throw conversationNotFound();
    }
    return { id, ...(stored === null && { title: known.title }) };
  }

  private async assertWithinRateLimit(owner: ConversationOwner): Promise<void> {
    let secondsToWait: number;
    try {
      secondsToWait = await this.rateLimiter.consume(ownerKey(owner));
    } catch (error: unknown) {
      // Fail closed: without counters the LLM cost cannot be bounded.
      this.logger.error(
        `Consultation rate limiter failed: ${errorName(error)}`,
      );
      throw consultationUnavailable();
    }
    if (secondsToWait > 0) throw consultationRateLimited(secondsToWait);
  }

  /** /v1/analyze, or the keyword rules when it times out or fails. */
  private async analyze(input: {
    message: string;
    history: HistoryTurn[];
    profile: NeedProfile;
    language: AiLanguage;
    sensitive: boolean;
    catalog: CatalogOptions | undefined;
  }): Promise<AnalysisResult> {
    try {
      const result = await this.lightrag.analyze({
        message: input.message,
        history: input.history,
        profile: input.profile,
        language: input.language,
        ...(input.catalog === undefined ? {} : { catalog: input.catalog }),
      });
      return {
        intents: result.intents,
        slots: result.slots,
        missingSlots: result.missingSlots,
        clarifyingQuestion: result.clarifyingQuestion,
        flags: {
          ...result.flags,
          sensitive_data: result.flags.sensitive_data || input.sensitive,
        },
        unmatched: result.unmatched,
        personalTraits: result.personalTraits,
        language: result.language,
        fallback: false,
      };
    } catch (error: unknown) {
      if (!(error instanceof LightragError)) {
        throw error;
      }
      this.logger.warn(
        `/v1/analyze failed (${error.kind}); using keyword rules`,
      );
      return analyzeWithKeywords(
        input.message,
        input.language,
        input.sensitive,
      );
    }
  }
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface OwnedConversation {
  readonly id: string;
  /** Given when it was opened. Only until its first message has it. */
  readonly title?: string;
}

/** Everybody can chat. V3 knows a guest who proved a phone or email by `users.id`. */
function readActor(wire: SendAiMessageRequest['actor']): {
  owner: ConversationOwner;
  audience: Audience;
} {
  const actor: ParsedVerifiedActor = parseVerifiedActor(wire);
  switch (actor.kind) {
    case 'USER':
      return {
        owner: { kind: 'USER', userId: actor.userId.toLowerCase() },
        audience: 'ACCOUNT',
      };
    case 'VERIFIED_GUEST':
      return {
        owner: { kind: 'USER', userId: actor.customerIdentityId.toLowerCase() },
        audience: 'VERIFIED_GUEST',
      };
    case 'GUEST_SESSION':
      return {
        owner: { kind: 'GUEST_SESSION', guestSessionId: actor.guestSessionId },
        audience: 'ANONYMOUS',
      };
  }
}

function isSameOwner(a: ConversationOwner, b: ConversationOwner): boolean {
  return ownerKey(a) === ownerKey(b);
}

function readQuestion(value: string | undefined): string {
  const question = (value ?? '').trim();
  if (question === '' || question.length > MAX_QUESTION_LENGTH) {
    throw new BadRequestException('Question must be 1..2000 characters');
  }
  return question;
}

function maskQuestion(question: string): { text: string; sensitive: boolean } {
  const { text, sensitive } = maskSensitiveData(question);
  // A mark can be longer than what it hides.
  return { text: text.slice(0, MAX_QUESTION_LENGTH), sensitive };
}

function readLanguage(value: string | undefined): AiLanguage | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const language = AI_LANGUAGES.find((candidate) => candidate === value);
  if (language === undefined) {
    throw new BadRequestException('Language must be vi or en');
  }
  return language;
}

function toHistory(messages: MessageRecord[]): HistoryTurn[] {
  return messages.flatMap(({ role, content, metadata }) => {
    const {
      failed,
      clarifyingQuestion,
      storeQuestionStatus,
      answersMessageId,
    } = readMessageMetadata(metadata);
    // The assistant answers from the documents, not from what a Manager told one customer.
    if (failed || storeQuestionStatus || answersMessageId) return [];
    return {
      role: role === 'USER' ? ('user' as const) : ('assistant' as const),
      // The model must see the question it asked, so a short reply ("bạc") has context.
      content: (clarifyingQuestion === null
        ? content
        : `${content}\n\n${clarifyingQuestion}`
      ).slice(0, MAX_HISTORY_CONTENT),
    };
  });
}

function toFailure(error: unknown): {
  code: 'CONSULTATION_UNAVAILABLE' | 'CONSULTATION_TIMEOUT';
  exception: RpcException;
} {
  if (error instanceof LightragError && error.kind === 'TIMEOUT') {
    return { code: 'CONSULTATION_TIMEOUT', exception: consultationTimeout() };
  }
  return {
    code: 'CONSULTATION_UNAVAILABLE',
    exception: consultationUnavailable(),
  };
}

function isAnswered(
  parts: RoutePart[],
  query: QueryOutput | undefined,
  catalogChecked: boolean,
): boolean {
  return parts.some((part) =>
    part.kind === 'KNOWLEDGE'
      ? query?.answered === true
      : ANSWERED_TEMPLATES.has(part.template) ||
        (part.template === 'availability_check' && catalogChecked),
  );
}

function composeAnswer(
  decision: RouteDecision,
  query: QueryOutput | undefined,
  language: AiLanguage,
  products: ProductContext,
): string {
  const blocks: string[] = [];
  if (decision.apologise) {
    blocks.push(apologyLine(language));
  }
  const askedAvailability = decision.parts.some(
    (part) => part.intent === 'availability_check',
  );
  // The catalog result (a named template, or unavailable options, rings and availability) is
  // written once per turn, in place of the first part it answers; it replaces the "cannot check
  // stock" template.
  const withRef = products.refStatus !== '';
  let catalogShown = false;
  // One knowledge query answers every KNOWLEDGE part of the turn: its text is written once.
  let knowledgeShown = false;
  for (const part of decision.parts) {
    const isKnowledge = part.kind === 'KNOWLEDGE';
    const text =
      isKnowledge && !knowledgeShown ? (query?.answer.trim() ?? '') : '';
    if (text !== '') {
      knowledgeShown = true;
    }
    if (products.searched && isCatalogPart(part, withRef)) {
      if (!catalogShown) {
        blocks.push(
          ...(withRef
            ? templateRefBlocks(products, language, text)
            : catalogBlocks(products, language, text, askedAvailability)),
        );
        catalogShown = true;
      } else if (text !== '') {
        blocks.push(text);
      }
    } else if (part.kind === 'TEMPLATE') {
      blocks.push(renderTemplate(part.template, language));
    } else if (text !== '') {
      blocks.push(text);
    } else if (!knowledgeShown) {
      blocks.push(noAnswerLine(language));
      knowledgeShown = true;
    }
  }
  // A resolved template answers the question; no "did I understand you?" line.
  if (decision.confirm && products.refStatus !== 'MATCHED') {
    blocks.push(confirmLine(language));
  }
  if (decision.sensitiveReminder) {
    blocks.push(sensitiveReminderLine(language));
  }
  return blocks.join('\n\n');
}

function pickActions(
  { actionCodes }: RouteDecision,
  answered: boolean,
): AiActionCode[] {
  return answered || actionCodes.includes('CONTACT_STORE')
    ? actionCodes
    : [...actionCodes.slice(0, 2), 'CONTACT_STORE'];
}

function toActions(codes: AiActionCode[], language: AiLanguage): AiAction[] {
  return codes.map((code) => ({
    type: 'LINK' as const,
    code,
    label: actionLabel(code, language),
  }));
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

export const PRODUCT_SEARCH_LIMIT = 4;
const MAX_PRODUCT_SEARCH_MS = 3_000;
/** A search after the knowledge query still gets this long even when the budget is spent. */
const MIN_PRODUCT_SEARCH_MS = 1_000;

interface FoundProducts {
  /** False: Commerce did not answer, so nothing can be said about the rings. */
  checked: boolean;
  candidates: ProductCandidateRecord[];
  /** Rings that fit but are sold out. */
  soldOutCount: number;
  /** The advised filters matched nothing; these are the unfiltered alternatives. */
  adviceFallback: boolean;
  /** Result of a template lookup; '' without one. */
  refStatus: RingNameStatus | '';
}

const NO_PRODUCTS: FoundProducts = {
  checked: false,
  candidates: [],
  soldOutCount: 0,
  adviceFallback: false,
  refStatus: '',
};

function toFound(result: ProductSearchResult | undefined): FoundProducts {
  if (result === undefined) return NO_PRODUCTS;
  const { candidates, soldOutCount, nameStatus } = result;
  return {
    checked: true,
    candidates,
    soldOutCount,
    adviceFallback: false,
    refStatus: nameStatus,
  };
}

function sameFilters(a: ProductSearchInput, b: ProductSearchInput): boolean {
  return (
    a.materialFamilies.join() === b.materialFamilies.join() &&
    a.gemstoneTypes.join() === b.gemstoneTypes.join()
  );
}
/** /v1/analyze knows only the last two. */
const ENGRAVING_TYPES: ReadonlySet<string> = new Set([
  'TEXT',
  'SOUNDWAVE',
  'FINGERPRINT',
]);

/** The answer of the API: the names of the fields are those the web already reads. */
function toProductCandidate(ring: ProductCandidateRecord): ProductCandidate {
  return {
    templateId: ring.templateId,
    code: ring.code,
    name: ring.name,
    priceFromVnd: ring.priceFromVnd,
    currency: 'VND',
    priceFromVariantId: ring.priceFromVariantId,
    priceFromMaterial: ring.materialPrices[0]?.name ?? '',
    materials: ring.materialPrices.map(({ name }) => name),
    personalizationPackages: ring.engravingTypes,
    availability: ring.inStock ? 'READY' : 'OUT_OF_STOCK',
    materialPrices: ring.materialPrices,
    gemstoneTypes: ring.gemstoneTypes,
  };
}

/** Need profile -> Commerce advice filter. Values come from the analyze catalog (lowercase). */
export function productSearchInput(
  profile: NeedProfile,
  remainingMs: number,
  advice: CatalogOptions | null = null,
): ProductSearchInput {
  const upper = (values: string[] | null | undefined): string[] =>
    (values ?? [])
      .map((v) => v.trim().toUpperCase())
      .filter((v) => v !== '' && v !== 'NONE');
  const budget = profile.budget_vnd?.max ?? undefined;
  const engravingType = (profile.personalization ?? '').toUpperCase();
  return {
    ...(typeof budget === 'number' && budget > 0
      ? { budgetMaxVnd: budget }
      : {}),
    // The customer's choice (including an explicit "no stone") wins over the advice.
    materialFamilies: upper(profile.material ?? advice?.materials),
    gemstoneTypes: upper(profile.gemstone ?? advice?.gemstones),
    ...(ENGRAVING_TYPES.has(engravingType) ? { engravingType } : {}),
    limit: PRODUCT_SEARCH_LIMIT,
    timeoutMs: Math.max(
      MIN_PRODUCT_SEARCH_MS,
      Math.min(MAX_PRODUCT_SEARCH_MS, remainingMs - 1_000),
    ),
  };
}

/**
 * Catalog part of the answer: unavailable options (F-11 AC3), the knowledge text or a line that
 * introduces the rings, then their availability when the customer asked about it.
 */
function catalogBlocks(
  products: ProductContext,
  language: AiLanguage,
  text: string,
  askedAvailability: boolean,
): string[] {
  const blocks: string[] = [];
  if (products.unavailable.length > 0) {
    blocks.push(unavailableLine(language, products.unavailable));
  }
  if (text !== '') {
    blocks.push(text);
    if (products.adviceFallback) {
      blocks.push(alternativesLine(language));
    }
  } else if (products.count === 0) {
    blocks.push(noProductsLine(language, products.soldOut));
  } else {
    blocks.push(
      products.unavailable.length > 0
        ? alternativesLine(language)
        : productsLine(language),
    );
  }
  if (askedAvailability && products.count > 0) {
    blocks.push(inStockLine(language), stockNoteLine(language));
  }
  return blocks;
}

/**
 * Answer about a named template: its details (materials and prices, stones, engraving,
 * availability) and the options it lacks; or the list to choose from; or suggestions when it is
 * not found or not sold.
 */
function templateRefBlocks(
  products: ProductContext,
  language: AiLanguage,
  text: string,
): string[] {
  const blocks: string[] = [];
  if (products.unavailable.length > 0) {
    blocks.push(unavailableLine(language, products.unavailable));
  }
  const ref = products.refText.slice(0, 60);
  const first = products.candidates[0];
  if (products.refStatus === 'MATCHED' && first !== undefined) {
    blocks.push(
      templateDetailsLine(language, {
        name: first.name,
        code: first.code,
        materials: first.materialPrices,
        gemstoneTypes: first.gemstoneTypes,
        engravingTypes: first.engravingTypes,
        inStock: first.inStock,
      }),
    );
    const offered = offeredOptions(products.requested, first);
    if (offered.length > 0) {
      blocks.push(templateHasLine(language, offered));
    }
    const lacking = lackingOptions(products.requested, first);
    if (lacking.length > 0) {
      blocks.push(templateLacksLine(language, lacking));
    }
    if (text !== '') {
      blocks.push(text);
    }
    blocks.push(priceEstimateLine(language), stockNoteLine(language));
    return blocks;
  }
  if (products.refStatus === 'AMBIGUOUS') {
    blocks.push(refAmbiguousLine(language, ref));
  } else {
    blocks.push(
      products.refStatus === 'NOT_SOLD'
        ? refNotSoldLine(language)
        : refNotFoundLine(language, ref),
    );
    blocks.push(
      products.count > 0
        ? alternativesLine(language)
        : noProductsLine(language, products.soldOut),
    );
  }
  if (text !== '') {
    blocks.push(text);
  }
  return blocks;
}

/** Options in this turn's slots that the stored profile did not already have. */
function newlyAsked(
  current: string[] | null | undefined,
  stored: string[] | null | undefined,
): string[] {
  const before = new Set((stored ?? []).map((v) => v.toLowerCase()));
  return (current ?? []).filter((v) => !before.has(v.toLowerCase()));
}

/** Materials (by family) and stones the customer asked for that the named template offers. */
function offeredOptions(
  requested: { materials: string[]; gemstones: string[] },
  template: ProductCandidateRecord,
): string[] {
  const families = new Set(requested.materials.map((m) => m.toUpperCase()));
  const stones = new Set(requested.gemstones.map((g) => g.toUpperCase()));
  return [
    ...template.materialPrices
      .filter((m) => families.has(m.family.toUpperCase()))
      .map((m) => m.name),
    ...template.gemstoneTypes
      .filter((s) => stones.has(s.toUpperCase()))
      .map((s) => s.toLowerCase().replace(/_/g, ' ')),
  ];
}

/** Materials / stones the customer asked for that the named template does not offer. */
function lackingOptions(
  requested: { materials: string[]; gemstones: string[] },
  template: ProductCandidateRecord,
): string[] {
  const families = new Set(
    template.materialPrices.map((m) => m.family.toUpperCase()),
  );
  const stones = new Set(template.gemstoneTypes.map((s) => s.toUpperCase()));
  return [
    ...requested.materials.filter((m) => !families.has(m.toUpperCase())),
    ...requested.gemstones.filter(
      (g) => g.toLowerCase() !== 'none' && !stones.has(g.toUpperCase()),
    ),
  ];
}

interface ProductContext {
  /** A Commerce search ran (recommend_ring / availability_check, catalog available). */
  searched: boolean;
  count: number;
  /** Rings that fit but are not shown, because they are sold out. */
  soldOut: number;
  /** The advice matched no ring; the rings shown are alternatives. */
  adviceFallback: boolean;
  /** What became of the named ring ('' without one) and the name as asked. */
  refStatus: RingNameStatus | '';
  refText: string;
  candidates: ProductCandidateRecord[];
  /** Materials / stones asked about in this message, compared with a named template. */
  requested: { materials: string[]; gemstones: string[] };
  /** Requested options the catalog does not offer (F-11 AC3). */
  unavailable: string[];
}

/** Gold karat ("18k", "14 kt", "24 karat") or a fineness number ("925", "750"). */
const PURITY = /^(?:\d{1,2}\s*(?:k|kt|karat)|\d{3})$/i;

/**
 * Unmatched values from /v1/analyze that really are missing from the catalog. A value that
 * contains or is contained in an offered option (for example `silver_925` vs `silver`) is a
 * model naming slip, not a missing option, and is dropped so the customer is not misinformed.
 */
export function unavailableOptions(
  unmatched: string[],
  catalog: CatalogOptions | undefined,
  /** Personal traits and the named template: never reported as missing options. */
  notOptions: string[] = [],
): string[] {
  if (catalog === undefined) {
    return [];
  }
  const offered = [...catalog.materials, ...catalog.gemstones].map((o) =>
    o.toLowerCase(),
  );
  const excluded = notOptions
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t !== '');
  const out: string[] = [];
  for (const raw of unmatched) {
    const value = raw.trim().toLowerCase();
    if (
      value === '' ||
      value === 'none' ||
      // The catalog options are metal types only ("gold"), so a purity ("18k", "925") is not
      // a missing option.
      PURITY.test(value) ||
      // A trait ("da ngăm") or the template name ("nhẫn signet") is not a missing option.
      excluded.some((t) => t.includes(value) || value.includes(t)) ||
      offered.some((o) => value.includes(o) || o.includes(value)) ||
      out.includes(raw.trim())
    ) {
      continue;
    }
    out.push(raw.trim());
  }
  return out.slice(0, 5);
}
