// gRPC contract for the Experience AI consultation chat, mirrors proto/experience/v1/consultation.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export const CONSULTATION_SERVICE_NAME = 'ConsultationService';

export const AI_ACTION_CODES = [
  'BROWSE_CATALOG',
  'CONFIGURE_RING',
  'VIEW_ORDERS',
  'CREATE_AFTER_SALES_CLAIM',
  'VIEW_CLAIMS',
  'CONTACT_STORE',
  'SIGN_IN',
] as const;
export type AiActionCode = (typeof AI_ACTION_CODES)[number];

export const AI_LANGUAGES = ['vi', 'en'] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

/** Stable error codes carried in the gRPC status message. */
export const CONSULTATION_ERROR_CODES = [
  'CONVERSATION_NOT_FOUND',
  'CONSULTATION_RATE_LIMITED',
  'CONSULTATION_UNAVAILABLE',
  'CONSULTATION_TIMEOUT',
] as const;
export type ConsultationErrorCode = (typeof CONSULTATION_ERROR_CODES)[number];

/** In the details of CONSULTATION_RATE_LIMITED; its message is a whole number of seconds. */
export const RETRY_AFTER_SECONDS = 'RETRY_AFTER_SECONDS';

export interface CreateAiConversationRequest {
  actor: VerifiedActor;
  title?: string;
}

export interface CreateAiConversationResponse {
  conversationId: string;
  startedAt: string;
}

export interface SendAiMessageRequest {
  actor: VerifiedActor;
  conversationId: string;
  question: string;
  language?: AiLanguage;
  /** Template from the FE product page; the answer is about that template. */
  templateId?: string;
}

export interface AiAction {
  type: 'LINK';
  code: AiActionCode;
  label: string;
}

/** A knowledge document the answer cites. */
export interface AiReference {
  documentId: string;
  title: string;
}

export interface SendAiMessageResponse {
  messageId: string;
  answer: string;
  answered: boolean;
  intent: string;
  /** Empty when no follow-up question is needed. */
  clarifyingQuestion?: string;
  actions: AiAction[];
  references: AiReference[];
  /** Rings from the catalog; may be absent when empty. */
  productCandidates?: ProductCandidate[];
}

export const RING_AVAILABILITIES = ['READY', 'OUT_OF_STOCK'] as const;
export type RingAvailability = (typeof RING_AVAILABILITIES)[number];

/** The "price from" of the catalog page, not a quote. */
export interface ProductCandidate {
  templateId: string;
  code: string;
  name: string;
  priceFromVnd: number;
  currency: string;
  priceFromVariantId: string;
  priceFromMaterial: string;
  materials?: string[];
  /** TEXT, SOUNDWAVE, FINGERPRINT. */
  personalizationPackages?: string[];
  /** A snapshot, nothing is held. A ring that is sold out is only here when it was named. */
  availability: RingAvailability;
  /** Matching materials with their own "price from", cheapest first. */
  materialPrices?: ProductMaterialPrice[];
  /** Stone types offered with this template (uppercase). */
  gemstoneTypes?: string[];
}

export interface ProductMaterialPrice {
  name: string;
  family: string;
  priceFromVnd: number;
}

export interface ListAiMessagesRequest {
  actor: VerifiedActor;
  conversationId: string;
  cursor?: string;
  limit?: number;
}

export interface AiMessageItem {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  /** ASSISTANT only: follow-up question asked with this answer; empty when none. */
  clarifyingQuestion?: string;
  references: AiReference[];
  /** ASSISTANT only: the rings that were suggested. */
  ringTemplateIds?: string[];
  createdAt: string;
  /** ASSISTANT only. None for an answer from before they were kept. */
  actions?: AiAction[];
  /** USER only: the turn failed, so no answer follows. */
  isFailed?: boolean;
}

export interface ListAiMessagesResponse {
  items: AiMessageItem[];
  nextCursor?: string;
}

export interface ListAiConversationsRequest {
  actor: VerifiedActor;
  cursor?: string;
  limit?: number;
}

export interface AiConversationItem {
  id: string;
  title: string;
  startedAt: string;
  lastMessageAt: string;
}

export interface ListAiConversationsResponse {
  items: AiConversationItem[];
  nextCursor?: string;
}

/** AI-005: `guestSessionId` is the IAM-validated id, never a client-chosen value. */
export interface ClaimGuestAiConversationsRequest {
  actor: VerifiedActor;
  guestSessionId: string;
}

export interface ClaimGuestAiConversationsResponse {
  claimedCount: number;
}

export interface ConsultationServiceClient {
  createAiConversation(
    request: CreateAiConversationRequest,
    metadata?: Metadata,
  ): Observable<CreateAiConversationResponse>;
  sendAiMessage(
    request: SendAiMessageRequest,
    metadata?: Metadata,
  ): Observable<SendAiMessageResponse>;
  listAiMessages(
    request: ListAiMessagesRequest,
    metadata?: Metadata,
  ): Observable<ListAiMessagesResponse>;
  listAiConversations(
    request: ListAiConversationsRequest,
    metadata?: Metadata,
  ): Observable<ListAiConversationsResponse>;
  claimGuestAiConversations(
    request: ClaimGuestAiConversationsRequest,
    metadata?: Metadata,
  ): Observable<ClaimGuestAiConversationsResponse>;
}
