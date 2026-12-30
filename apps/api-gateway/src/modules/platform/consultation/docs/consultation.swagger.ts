import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AiMessageItemDto,
  ClaimGuestAiConversationsResponseDto,
  CreateAiConversationResponseDto,
  ListAiConversationsResponseDto,
  ListAiMessagesResponseDto,
  SendAiMessageResponseDto,
} from '../dto/consultation.dto';

const CONVERSATION_ID = ApiParam({
  name: 'conversationId',
  type: String,
  format: 'uuid',
  description: 'Conversation id (owner only)',
});

export function ApiCreateAiConversationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[AI-001] Create a consultation conversation',
      description:
        'For everybody: signed in, a guest who proved a phone, or an anonymous guest session. Gives an id only; the conversation is stored with its first message.',
    }),
    ApiSuccessResponse({
      type: CreateAiConversationResponseDto,
      status: 201,
      description: 'Conversation created',
    }),
    ApiResponse({ status: 503, description: 'CONSULTATION_UNAVAILABLE' }),
  );
}

export function ApiSendAiMessageDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[AI-002] Send a message to the consultation assistant',
      description:
        'Answers from ACTIVE knowledge documents only (up to 20 s). The assistant never changes a design, price, stock, order, consent or claim; it only suggests links. Personal data in the question is masked before it reaches the model and before storage. Limits per owner: 20 messages / 10 minutes and 200 / day. A follow-up question for missing details is returned only in clarifyingQuestion, never inside answer. The error message carries a stable code: CONVERSATION_NOT_FOUND (404), CONSULTATION_RATE_LIMITED (429), CONSULTATION_UNAVAILABLE (503), CONSULTATION_TIMEOUT (504); after 503/504 the question is kept.',
    }),
    CONVERSATION_ID,
    ApiSuccessResponse({
      type: SendAiMessageResponseDto,
      status: 201,
      description: 'Assistant answer',
    }),
    ApiResponse({
      status: 404,
      description: 'CONVERSATION_NOT_FOUND (missing or another owner)',
    }),
    ApiResponse({
      status: 429,
      description:
        'CONSULTATION_RATE_LIMITED; `details` holds RETRY_AFTER_SECONDS with the seconds to wait in `message`',
    }),
    ApiResponse({ status: 503, description: 'CONSULTATION_UNAVAILABLE' }),
    ApiResponse({ status: 504, description: 'CONSULTATION_TIMEOUT' }),
  );
}

export function ApiAskStoreDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[AI-006] Send a question on to the store',
      description:
        'For a signed-in customer or a guest who proved a phone or email; an anonymous guest signs in or proves a phone first, then moves the chat with `claim-guest`. The assistant does not answer: the question is in the conversation as WAITING until a Manager answers, and the answer comes into the same conversation with `answersMessageId`. Tell the customer that the store can then read this conversation. Personal data in the question is masked. It counts for the same limits as a message.',
    }),
    CONVERSATION_ID,
    ApiSuccessResponse({
      type: AiMessageItemDto,
      status: 201,
      description: 'The question as it is kept',
    }),
    ApiResponse({ status: 404, description: 'CONVERSATION_NOT_FOUND' }),
    ApiResponse({
      status: 429,
      description:
        'CONSULTATION_RATE_LIMITED; `details` holds RETRY_AFTER_SECONDS with the seconds to wait in `message`',
    }),
    ApiResponse({ status: 503, description: 'CONSULTATION_UNAVAILABLE' }),
  );
}

export function ApiListAiMessagesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[AI-003] List messages of a conversation',
      description:
        'Owner only. Oldest first, cursor pagination. Prices and stock are not kept, because they change: read the templates of `ringTemplateIds` for those of now.',
    }),
    CONVERSATION_ID,
    ApiSuccessResponse({
      type: ListAiMessagesResponseDto,
      status: 200,
      description: 'Messages page',
    }),
    ApiResponse({ status: 404, description: 'CONVERSATION_NOT_FOUND' }),
  );
}

export function ApiClaimGuestAiConversationsDocs() {
  return applyDecorators(
    ApiSecurity('guest-session'),
    ApiOperation({
      summary: '[AI-005] Move my guest conversations to my account',
      description:
        'Call once right after sign-in, or after a guest proved a phone, with that credential AND the X-Guest-Session token the browser chatted with. Every conversation of that session moves with its messages, also one that is being answered now. A second call returns claimedCount 0. Keep the guest token until the guest cart has moved too (`POST /cart/claim-guest`).',
    }),
    ApiSuccessResponse({
      type: ClaimGuestAiConversationsResponseDto,
      status: 200,
      description: 'Conversations moved',
    }),
    ApiResponse({
      status: 400,
      description: 'GUEST_SESSION_REQUIRED: X-Guest-Session header missing',
    }),
    ApiResponse({
      status: 401,
      description:
        'Missing or invalid credential, or GUEST_SESSION_INVALID (expired or unknown guest token)',
    }),
    ApiResponse({ status: 503, description: 'CONSULTATION_UNAVAILABLE' }),
  );
}

export function ApiListAiConversationsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[AI-004] List my consultation conversations',
      description:
        'Conversations of the caller with at least one message, newest first, cursor pagination. An anonymous guest (X-Guest-Session) sees those of that session only.',
    }),
    ApiSuccessResponse({
      type: ListAiConversationsResponseDto,
      status: 200,
      description: 'Conversations page',
    }),
  );
}
