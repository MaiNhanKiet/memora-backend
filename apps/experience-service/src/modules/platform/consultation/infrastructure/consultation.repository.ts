import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  Prisma,
  ai_conversations,
  ai_messages,
} from '../../../../../generated/prisma/client';
import {
  ConsultationRepository,
  type ConversationRecord,
  type MessageRecord,
  type PageCursor,
  type SaveTurnInput,
} from '../application/consultation.ports';
import type { ConversationOwner } from '../domain/consultation.types';

function toJson(value: Record<string, unknown>): Prisma.InputJsonObject {
  // The round trip drops `undefined` and anything that is not plain JSON.
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}

function ownerFilter(
  owner: ConversationOwner,
): Prisma.ai_conversationsWhereInput {
  return owner.kind === 'USER'
    ? { user_id: owner.userId }
    : { guest_session_id: owner.guestSessionId };
}

function toConversation(row: ai_conversations): ConversationRecord {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    context: row.context_json,
    startedAt: row.started_at,
    lastMessageAt: row.last_message_at,
  };
}

const SAVE_TURN_TRANSACTION = { maxWait: 10_000, timeout: 10_000 } as const;

function hasErrorFlag(structured: unknown): boolean {
  return (
    typeof structured === 'object' &&
    structured !== null &&
    'error' in structured
  );
}

function readClarifyingQuestion(structured: unknown): string | null {
  if (typeof structured !== 'object' || structured === null) {
    return null;
  }
  const value = (structured as Record<string, unknown>).clarifyingQuestion;
  return typeof value === 'string' && value !== '' ? value : null;
}

function toMessage(row: ai_messages): MessageRecord {
  return {
    id: row.id,
    role: row.role as MessageRecord['role'],
    content: row.content,
    failed: hasErrorFlag(row.structured_context_json),
    clarifyingQuestion: readClarifyingQuestion(row.structured_context_json),
    retrievalTrace: row.retrieval_trace_json,
    createdAt: row.created_at,
  };
}

/** Prisma adapter for `platform.ai_conversations` and `platform.ai_messages`. */
@Injectable()
export class PrismaConsultationRepository extends ConsultationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async createConversation(
    owner: ConversationOwner,
    title: string | null,
  ): Promise<ConversationRecord> {
    const row = await this.prisma.ai_conversations.create({
      data: {
        user_id: owner.kind === 'USER' ? owner.userId : null,
        guest_session_id:
          owner.kind === 'GUEST_SESSION' ? owner.guestSessionId : null,
        title,
        // Explicit, millisecond precision: keeps the list cursor exact.
        started_at: new Date(),
      },
    });
    return toConversation(row);
  }

  async findOwnedConversation(
    id: string,
    owner: ConversationOwner,
  ): Promise<ConversationRecord | null> {
    const row = await this.prisma.ai_conversations.findFirst({
      where: { id, status: { not: 'DELETED' }, ...ownerFilter(owner) },
    });
    return row === null ? null : toConversation(row);
  }

  async listRecentMessages(
    conversationId: string,
    limit: number,
  ): Promise<MessageRecord[]> {
    const rows = await this.prisma.ai_messages.findMany({
      where: { conversation_id: conversationId },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.reverse().map(toMessage);
  }

  async saveTurn(
    input: SaveTurnInput,
  ): Promise<{ assistantMessageId?: string }> {
    // Explicit timestamps: now() is the transaction start and would tie both rows.
    const userAt = new Date();
    const assistantAt = new Date(userAt.getTime() + 1);
    const lastAt = input.assistant === undefined ? userAt : assistantAt;
    return this.prisma.$transaction(
      async (tx) => {
        await tx.ai_messages.create({
          data: {
            conversation_id: input.conversationId,
            role: 'USER',
            content: input.user.content,
            structured_context_json: toJson(input.user.structuredContext),
            created_at: userAt,
          },
        });
        let assistantMessageId: string | undefined;
        if (input.assistant !== undefined) {
          const assistant = await tx.ai_messages.create({
            data: {
              conversation_id: input.conversationId,
              role: 'ASSISTANT',
              content: input.assistant.content,
              structured_context_json: toJson(
                input.assistant.structuredContext,
              ),
              retrieval_query: input.assistant.retrievalQuery,
              retrieval_trace_json: toJson(input.assistant.retrievalTrace),
              model_name: input.assistant.modelName,
              created_at: assistantAt,
            },
          });
          assistantMessageId = assistant.id;
        }
        await tx.ai_conversations.update({
          where: { id: input.conversationId },
          data: {
            context_json: toJson({ profile: input.profile }),
            last_message_at: lastAt,
          },
        });
        return { assistantMessageId };
      },
      // The turn is saved after a model call of up to 20 s; idle pool connections may be
      // closed by then and a new one can take > 2 s (Prisma's default wait) on a remote DB.
      SAVE_TURN_TRANSACTION,
    );
  }

  async listMessages(
    conversationId: string,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<MessageRecord[]> {
    const rows = await this.prisma.ai_messages.findMany({
      where: {
        conversation_id: conversationId,
        ...(cursor === null
          ? {}
          : {
              OR: [
                { created_at: { gt: cursor.at } },
                { created_at: cursor.at, id: { gt: cursor.id } },
              ],
            }),
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map(toMessage);
  }

  async listConversations(
    owner: ConversationOwner,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<ConversationRecord[]> {
    const rows = await this.prisma.ai_conversations.findMany({
      where: {
        ...ownerFilter(owner),
        status: { not: 'DELETED' },
        ...(cursor === null
          ? {}
          : {
              OR: [
                { started_at: { lt: cursor.at } },
                { started_at: cursor.at, id: { lt: cursor.id } },
              ],
            }),
      },
      orderBy: [{ started_at: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.map(toConversation);
  }

  async claimGuestConversations(
    guestSessionId: string,
    userId: string,
  ): Promise<number> {
    // One UPDATE: the owner CHECK (exactly one of user_id / guest_session_id) stays true, and a
    // row already moved no longer matches, so a repeated or concurrent claim moves nothing twice.
    const result = await this.prisma.ai_conversations.updateMany({
      where: { guest_session_id: guestSessionId, user_id: null },
      data: { user_id: userId, guest_session_id: null },
    });
    return result.count;
  }
}
