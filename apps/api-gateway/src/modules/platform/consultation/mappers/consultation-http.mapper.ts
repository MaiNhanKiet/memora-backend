import type {
  ListAiConversationsResponse,
  ListAiMessagesResponse,
  SendAiMessageResponse,
} from '@app/contracts';
import type {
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
    answered: response.answered,
    intent: response.intent,
    clarifyingQuestion: emptyToNull(response.clarifyingQuestion),
    actions: response.actions ?? [],
    references: response.references ?? [],
    // D-AI-02 phase 2: suggestions from Commerce (recommend_ring only).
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
      availability: c.availability ?? '',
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
    items: (response.items ?? []).map((item) => ({
      ...item,
      clarifyingQuestion: emptyToNull(item.clarifyingQuestion),
      references: item.references ?? [],
    })),
    nextCursor: emptyToNull(response.nextCursor),
  };
}

export function toListAiConversationsHttp(
  response: ListAiConversationsResponse,
): ListAiConversationsResponseDto {
  return {
    items: (response.items ?? []).map((item) => ({
      id: item.id,
      title: emptyToNull(item.title),
      status: item.status,
      startedAt: item.startedAt,
      lastMessageAt: emptyToNull(item.lastMessageAt),
    })),
    nextCursor: emptyToNull(response.nextCursor),
  };
}
