import {
  AI_ACTION_CODES,
  type AiActionCode,
  type AiLanguage,
} from '@app/contracts';
import type {
  AnalysisResult,
  NeedProfile,
  RouteDecision,
} from './consultation.types';

/**
 * `platform.chat_messages.metadata`, with snake_case keys. It holds how a message was handled,
 * never personal data. An answer always has `ring_template_ids` and `source_document_ids`.
 */
export type MessageMetadata = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `error_code` keeps the question away from the model in the next turns. */
export function failedQuestion(input: {
  errorCode: string;
  decision: RouteDecision;
  analysis: AnalysisResult;
  profile: NeedProfile;
}): MessageMetadata {
  return {
    error_code: input.errorCode,
    ...describeDecision(input.decision, input.analysis),
    profile: input.profile,
  };
}

export function answerMetadata(input: {
  decision: RouteDecision;
  analysis: AnalysisResult;
  profile: NeedProfile;
  answered: boolean;
  language: AiLanguage;
  clarifyingQuestion: string;
  actionCodes: AiActionCode[];
  ringTemplateIds: string[];
  sourceDocumentIds: string[];
  suggestedFilters: { materials: string[]; gemstones: string[] } | null;
  ringName: { status: string; fromPage: boolean } | null;
  model: string | null;
  latencyMs: number;
}): MessageMetadata {
  return {
    ...describeDecision(input.decision, input.analysis),
    profile: input.profile,
    answered: input.answered,
    language: input.language,
    ...(input.clarifyingQuestion !== '' && {
      clarifying_question: input.clarifyingQuestion,
    }),
    action_codes: input.actionCodes,
    ring_template_ids: input.ringTemplateIds,
    source_document_ids: input.sourceDocumentIds,
    ...(input.suggestedFilters && {
      suggested_filters: input.suggestedFilters,
    }),
    ...(input.ringName && {
      ring_name: {
        status: input.ringName.status,
        from_page: input.ringName.fromPage,
      },
    }),
    model: input.model,
    latency_ms: input.latencyMs,
  };
}

function describeDecision(
  decision: RouteDecision,
  analysis: AnalysisResult,
): MessageMetadata {
  return {
    intent: decision.primaryIntent,
    confidence: decision.confidence,
    topic: decision.topic,
    flags: decision.flags,
    parts: decision.parts.map((part) => part.intent),
    confirm: decision.confirm,
    query_mode: decision.queryMode,
    analysis_fallback: analysis.fallback,
    unmatched: analysis.unmatched.slice(0, 10),
  };
}

export interface StoredMessageFacts {
  readonly failed: boolean;
  readonly language: AiLanguage;
  readonly clarifyingQuestion: string | null;
  readonly actionCodes: AiActionCode[];
  readonly ringTemplateIds: string[];
  readonly sourceDocumentIds: string[];
}

/** Reads defensively: an id that is not one is left out. */
export function readMessageMetadata(metadata: unknown): StoredMessageFacts {
  const {
    error_code: errorCode,
    language,
    clarifying_question: question,
    action_codes: actions,
    ring_template_ids: rings,
    source_document_ids: documents,
  } = asRecord(metadata);
  return {
    failed: typeof errorCode === 'string',
    language: language === 'en' ? 'en' : 'vi',
    clarifyingQuestion:
      typeof question === 'string' && question !== '' ? question : null,
    actionCodes: Array.isArray(actions)
      ? actions.filter((code: unknown): code is AiActionCode =>
          AI_ACTION_CODES.some((known) => known === code),
        )
      : [],
    ringTemplateIds: ids(rings),
    sourceDocumentIds: ids(documents),
  };
}

function ids(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (id): id is string => typeof id === 'string' && UUID.test(id),
      )
    : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}
