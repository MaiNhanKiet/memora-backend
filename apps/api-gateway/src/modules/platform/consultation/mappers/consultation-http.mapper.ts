import type {
  AiMessageItem,
  ListAiConversationsResponse,
  ListAiMessagesResponse,
  SendAiMessageResponse,
} from '@app/contracts';
import type {
  AiMessageItemDto,
  ListAiConversationsResponseDto,
  ListAiMessagesResponseDto,
  SendAiMessageResponseDto,
} from '../dto/consultation.dto';

function emptyToNull(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

export function toSendAiMessageHttp(
  response: SendAiMessageResponse,
): SendAiMessageResponseDto {
  return {
    messageId: response.messageId,
    answer: response.answer,
    answered: response.answered ?? false,
    intent: response.intent,
    clarifyingQuestion: emptyToNull(response.clarifyingQuestion),
    actions: response.actions ?? [],
    references: response.references ?? [],
    productCandidates: (response.productCandidates ?? []).map((c) => ({
      templateId: c.templateId,
      code: c.code,
      name: c.name,
      priceFromVnd: Number(c.priceFromVnd ?? 0),
      currency: c.currency || 'VND',
      priceFromVariantId: c.priceFromVariantId ?? '',
      priceFromMaterial: c.priceFromMaterial ?? '',
      materials: c.materials ?? [],
      personalizationPackages: c.personalizationPackages ?? [],
      availability: c.availability,
      materialPrices: (c.materialPrices ?? []).map((m) => ({
        name: m.name,
        family: m.family,
        priceFromVnd: Number(m.priceFromVnd ?? 0),
      })),
      gemstoneTypes: c.gemstoneTypes ?? [],
    })),
  };
}

export function toListAiMessagesHttp(
  response: ListAiMessagesResponse,
): ListAiMessagesResponseDto {
  return {
    items: (response.items ?? []).map(toAiMessageItemDto),
    nextCursor: emptyToNull(response.nextCursor),
  };
}

export function toAiMessageItemDto(item: AiMessageItem): AiMessageItemDto {
  return {
    id: item.id,
    role: item.role,
    content: item.content,
    clarifyingQuestion: emptyToNull(item.clarifyingQuestion),
    references: item.references ?? [],
    ringTemplateIds: item.ringTemplateIds ?? [],
    createdAt: item.createdAt,
    actions: item.actions ?? [],
    isFailed: item.isFailed ?? false,
    storeQuestionStatus: item.storeQuestionStatus ?? null,
    answersMessageId: item.answersMessageId ?? null,
  };
}

export function toListAiConversationsHttp(
  response: ListAiConversationsResponse,
): ListAiConversationsResponseDto {
  return {
    items: (response.items ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      startedAt: item.startedAt,
      lastMessageAt: item.lastMessageAt,
    })),
    nextCursor: emptyToNull(response.nextCursor),
  };
}
