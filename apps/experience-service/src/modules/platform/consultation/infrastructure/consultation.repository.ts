import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  ConsultationRepository,
  type ConversationRecord,
  type MessageRecord,
  type PageCursor,
  type SaveTurnInput,
  type SavedTurn,
  type StoredMessage,
} from '../application/consultation.ports';
import { titleFrom } from '../domain/conversation-title';
import type { MessageMetadata } from '../domain/message-metadata';

const SAVE_TURN_TRANSACTION = { maxWait: 10_000, timeout: 10_000 } as const;
/** Enough for `titleFrom`. */
const TITLE_SOURCE_LENGTH = 300;

/** A cursor has milliseconds, PostgreSQL has microseconds. */
const MESSAGE_MOMENT = Prisma.sql`date_trunc('milliseconds', created_at)`;

interface MessageRow {
  id: string;
  role: MessageRecord['role'];
  content: string;
  metadata: unknown;
  createdAt: Date;
}

@Injectable()
export class PrismaConsultationRepository extends ConsultationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findOwner(
    conversationId: string,
  ): Promise<{ userId: string | null } | null> {
    // The order puts a user before NULL: a claim that did not finish left both.
    const row = await this.prisma.chat_messages.findFirst({
      where: { conversation_id: conversationId },
      orderBy: { user_id: { sort: 'asc', nulls: 'last' } },
      select: { user_id: true },
    });
    return row === null ? null : { userId: row.user_id };
  }

  async findProfile(conversationId: string): Promise<unknown> {
    const [row] = await this.prisma.$queryRaw<{ profile: unknown }[]>`
      SELECT metadata -> 'profile' AS profile FROM platform.chat_messages
      WHERE conversation_id = ${conversationId}::uuid AND metadata ? 'profile'
      ORDER BY created_at DESC, id DESC LIMIT 1`;
    return row?.profile;
  }

  async listRecentMessages(
    conversationId: string,
    limit: number,
  ): Promise<MessageRecord[]> {
    const rows = await this.prisma.chat_messages.findMany({
      where: { conversation_id: conversationId },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.reverse().map((row) => ({
      id: row.id,
      role: row.role as MessageRecord['role'],
      content: row.content,
      metadata: row.metadata,
      createdAt: row.created_at,
    }));
  }

  async saveTurn(input: SaveTurnInput): Promise<SavedTurn | null> {
    try {
      return await this.trySaveTurn(input);
    } catch (error: unknown) {
      if (!isForeignKeyError(error)) throw error;
    }
    // IAM merged the guest into an account in between: the messages point to the account now.
    try {
      return await this.trySaveTurn(input);
    } catch (error: unknown) {
      if (isForeignKeyError(error)) return null;
      throw error;
    }
  }

  async listMessages(
    conversationId: string,
    cursor: PageCursor | null,
    limit: number,
  ): Promise<MessageRecord[]> {
    return this.prisma.$queryRaw<MessageRow[]>`
      SELECT id, role, content, metadata, ${MESSAGE_MOMENT} AS "createdAt"
      FROM platform.chat_messages
      WHERE conversation_id = ${conversationId}::uuid
        ${
          cursor === null
            ? Prisma.empty
            : Prisma.sql`AND (${MESSAGE_MOMENT}, id) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
        }
      ORDER BY ${MESSAGE_MOMENT}, id
      LIMIT ${limit}`;
  }

  async listConversations(
    owner: { userId: string } | { guestConversationIds: string[] },
    cursor: PageCursor | null,
    limit: number,
  ): Promise<ConversationRecord[]> {
    const own =
      'userId' in owner
        ? Prisma.sql`user_id = ${owner.userId}::uuid`
        : Prisma.sql`conversation_id = ANY(${owner.guestConversationIds}::uuid[]) AND user_id IS NULL`;
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        startedAt: Date;
        lastMessageAt: Date;
        title: string | null;
        question: string;
      }[]
    >`
      WITH conversations AS (
        SELECT conversation_id AS id,
          date_trunc('milliseconds', min(created_at)) AS started_at,
          max(created_at) AS last_message_at
        FROM platform.chat_messages WHERE ${own}
        GROUP BY conversation_id),
      page AS (
        SELECT * FROM conversations
        ${
          cursor === null
            ? Prisma.empty
            : Prisma.sql`WHERE (started_at, id) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
        }
        ORDER BY started_at DESC, id DESC
        LIMIT ${limit})
      SELECT page.id, page.started_at AS "startedAt", page.last_message_at AS "lastMessageAt",
        opening.title, opening.question
      FROM page CROSS JOIN LATERAL (
        SELECT metadata ->> 'title' AS title,
          left(content, ${TITLE_SOURCE_LENGTH}) AS question
        FROM platform.chat_messages
        WHERE conversation_id = page.id
        ORDER BY created_at, id LIMIT 1) opening
      ORDER BY page.started_at DESC, page.id DESC`;
    return rows.map(({ id, title, question, startedAt, lastMessageAt }) => ({
      id,
      title: title || titleFrom(question),
      startedAt,
      lastMessageAt,
    }));
  }

  async giveToUser(conversationIds: string[], userId: string): Promise<number> {
    if (conversationIds.length === 0) return 0;
    const [{ count }] = await this.prisma.$queryRaw<[{ count: number }]>`
      WITH moved AS (
        UPDATE platform.chat_messages SET user_id = ${userId}::uuid
        WHERE conversation_id = ANY(${conversationIds}::uuid[]) AND user_id IS NULL
        RETURNING conversation_id)
      SELECT count(DISTINCT conversation_id)::int AS count FROM moved`;
    return count;
  }

  private trySaveTurn({
    conversationId,
    userId,
    question,
    answer,
  }: SaveTurnInput): Promise<SavedTurn> {
    return this.prisma.$transaction(async (tx) => {
      await lockConversation(tx, conversationId);
      const [stored] = await tx.$queryRaw<
        [{ last: Date | null; ownerId: string | null; hasUnowned: boolean }]
      >`
        SELECT max(created_at) AS last,
          (array_agg(user_id) FILTER (WHERE user_id IS NOT NULL))[1] AS "ownerId",
          coalesce(bool_or(user_id IS NULL), false) AS "hasUnowned"
        FROM platform.chat_messages WHERE conversation_id = ${conversationId}::uuid`;
      const ownerId = stored.ownerId ?? userId;
      if (ownerId !== null && stored.hasUnowned) {
        await tx.chat_messages.updateMany({
          where: { conversation_id: conversationId, user_id: null },
          data: { user_id: ownerId },
        });
      }
      // Whole milliseconds, always later than what is there: the order of the messages is exact.
      const askedAt = Math.max(Date.now(), (stored.last?.getTime() ?? 0) + 1);
      const add = (
        role: MessageRecord['role'],
        { content, metadata }: StoredMessage,
        createdAt: number,
      ) =>
        tx.chat_messages.create({
          data: {
            conversation_id: conversationId,
            user_id: ownerId,
            role,
            content,
            metadata: toJson(metadata),
            created_at: new Date(createdAt),
          },
          select: { id: true },
        });
      const { id: questionId } = await add('USER', question, askedAt);
      const saved = { questionId, askedAt: new Date(askedAt) };
      if (answer === undefined) return saved;
      const { id } = await add('ASSISTANT', answer, askedAt + 1);
      return { ...saved, assistantMessageId: id };
    }, SAVE_TURN_TRANSACTION);
  }
}

/** Two turns of one conversation at once keep each question next to its answer. */
export async function lockConversation(
  tx: Prisma.TransactionClient,
  conversationId: string,
): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`chat:${conversationId}`}, 0))`;
}

function toJson(metadata: MessageMetadata): Prisma.InputJsonObject {
  // The round trip drops `undefined` and anything that is not plain JSON.
  return JSON.parse(JSON.stringify(metadata)) as Prisma.InputJsonObject;
}

function isForeignKeyError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2003'
  );
}
