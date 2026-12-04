import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import {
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
    ApiAllowGuest({ session: true }),
    ApiOperation({
      summary: '[AI-001] Create a consultation conversation',
      description:
        'Signed-in customers and anonymous guest sessions. The owner comes from the verified credential, never from the body.',
    }),
    ApiSuccessResponse({
      type: CreateAiConversationResponseDto,
      status: 201,
      description: 'Conversation created',
    }),
    ApiResponse({
      status: 403,
      description: 'Verified guests cannot own a conversation',
    }),
  );
}

export function ApiSendAiMessageDocs() {
  return applyDecorators(
    ApiAllowGuest({ session: true }),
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
    ApiResponse({ status: 429, description: 'CONSULTATION_RATE_LIMITED' }),
    ApiResponse({ status: 503, description: 'CONSULTATION_UNAVAILABLE' }),
    ApiResponse({ status: 504, description: 'CONSULTATION_TIMEOUT' }),
  );
}

export function ApiListAiMessagesDocs() {
  return applyDecorators(
    ApiAllowGuest({ session: true }),
    ApiOperation({
      summary: '[AI-003] List messages of a conversation',
      description: 'Owner only. Oldest first, cursor pagination.',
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
    ApiBearerAuth('bearer'),
    ApiSecurity('guest-session'),
    ApiOperation({
      summary: '[AI-005] Move my guest conversations to my account',
      description:
        'Call once right after sign-in or registration, with the Bearer token AND the X-Guest-Session token the browser chatted with as a guest. IAM validates the guest token; every conversation of that guest session moves to the signed-in user (messages included) and then shows in AI-004. Idempotent: a second call returns claimedCount 0. Keep the guest token until the guest cart has also been moved to the account (call both right after sign-in, in parallel); drop it only when both succeed.',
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
        'Missing or invalid Bearer token, or GUEST_SESSION_INVALID (expired or unknown guest token)',
    }),
  );
}

export function ApiListAiConversationsDocs() {
  return applyDecorators(
    ApiAllowGuest({ session: true }),
    ApiOperation({
      summary: '[AI-004] List my consultation conversations',
      description:
        'Conversations of the caller, newest first, cursor pagination: a signed-in user sees their own, an anonymous guest (X-Guest-Session) sees those of that guest session only. A new or expired guest session sees an empty list.',
    }),
    ApiSuccessResponse({
      type: ListAiConversationsResponseDto,
      status: 200,
      description: 'Conversations page',
    }),
  );
}
