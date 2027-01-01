import { Injectable } from '@nestjs/common';
import type { StoreQuestionStatus } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../audit/infrastructure/audit-event.data';
import {
  StoreQuestions,
  type MessageRecord,
  type StoreQuestionRecord,
} from '../application/consultation.ports';
import { storeAnswer } from '../domain/message-metadata';
import { lockConversation } from './consultation.repository';

const WAITING: StoreQuestionStatus = 'WAITING';
const ANSWERED: StoreQuestionStatus = 'ANSWERED';

interface QuestionRow {
  id: string;
  conversationId: string;
  customerUserId: string;
  question: string;
  status: StoreQuestionStatus;
  askedAt: Date;
  answer: string | null;
  answeredByUserId: string | null;
  answeredAt: Date | null;
}

/** They are messages: the state is `metadata.to_store`, the answer names its question. */
@Injectable()
export class PrismaStoreQuestions extends StoreQuestions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(
    status: StoreQuestionStatus,
    page: number,
    limit: number,
  ): Promise<{ items: StoreQuestionRecord[]; total: number }> {
    const order =
      status === WAITING
        ? Prisma.sql`q.created_at, q.id`
        : Prisma.sql`a.created_at DESC, q.id`;
    const [items, [{ total }]] = await Promise.all([
      this.read(
        Prisma.sql`q.metadata ->> 'to_store' = ${status}`,
        Prisma.sql`ORDER BY ${order} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      ),
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total FROM platform.chat_messages
        WHERE role = 'USER' AND metadata ->> 'to_store' = ${status}`,
    ]);
    return { items, total };
  }

  async find(questionId: string): Promise<StoreQuestionRecord | null> {
    const [question] = await this.read(
      Prisma.sql`q.id = ${questionId}::uuid AND q.metadata ? 'to_store'`,
    );
    return question ?? null;
  }

  async earlierMessages(
    questionId: string,
    limit: number,
  ): Promise<Pick<MessageRecord, 'role' | 'content' | 'createdAt'>[]> {
    const rows = await this.prisma.$queryRaw<
      Pick<MessageRecord, 'role' | 'content' | 'createdAt'>[]
    >`
      SELECT m.role, m.content, m.created_at AS "createdAt"
      FROM platform.chat_messages q
      JOIN platform.chat_messages m ON m.conversation_id = q.conversation_id
        AND (m.created_at, m.id) < (q.created_at, q.id)
      WHERE q.id = ${questionId}::uuid
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ${limit}`;
    return rows.reverse();
  }

  answer(
    questionId: string,
    text: string,
    staffUserId: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const stored = await tx.chat_messages.findUnique({
        where: { id: questionId },
        select: { conversation_id: true },
      });
      if (stored === null) return false;
      const conversationId = stored.conversation_id;
      await lockConversation(tx, conversationId);
      const [question] = await tx.$queryRaw<{ ownerId: string }[]>`
        UPDATE platform.chat_messages
        SET metadata = metadata || jsonb_build_object('to_store', ${ANSWERED}::text)
        WHERE id = ${questionId}::uuid AND role = 'USER'
          AND metadata ->> 'to_store' = ${WAITING}
        RETURNING user_id AS "ownerId"`;
      if (question === undefined) return false;
      const { _max: last } = await tx.chat_messages.aggregate({
        where: { conversation_id: conversationId },
        _max: { created_at: true },
      });
      // Whole milliseconds and last in the conversation, as `saveTurn` does it.
      const answeredAt = new Date(
        Math.max(Date.now(), (last.created_at?.getTime() ?? 0) + 1),
      );
      await tx.chat_messages.create({
        data: {
          conversation_id: conversationId,
          user_id: question.ownerId,
          role: 'ASSISTANT',
          content: text,
          metadata: storeAnswer(
            questionId,
            staffUserId,
          ) as Prisma.InputJsonObject,
          created_at: answeredAt,
        },
      });
      await tx.audit_events.create({
        data: auditEventData({
          actorUserId: staffUserId,
          action: 'STORE_QUESTION_ANSWERED',
          entityType: 'CHAT_MESSAGE',
          entityId: questionId,
          createdAt: answeredAt,
        }),
      });
      return true;
    });
  }

  private async read(
    where: Prisma.Sql,
    page: Prisma.Sql = Prisma.empty,
  ): Promise<StoreQuestionRecord[]> {
    const rows = await this.prisma.$queryRaw<QuestionRow[]>`
      SELECT q.id, q.conversation_id AS "conversationId",
        q.user_id AS "customerUserId", q.content AS question,
        q.metadata ->> 'to_store' AS status, q.created_at AS "askedAt",
        a.content AS answer, a.created_at AS "answeredAt",
        a.metadata ->> 'answered_by_user_id' AS "answeredByUserId"
      FROM platform.chat_messages q
      LEFT JOIN platform.chat_messages a ON a.conversation_id = q.conversation_id
        AND a.role = 'ASSISTANT'
        AND a.metadata ->> 'answers_message_id' = q.id::text
      WHERE q.role = 'USER' AND ${where}
      ${page}`;
    return rows.map(
      ({ answer, answeredByUserId, answeredAt, ...question }) => ({
        ...question,
        answer:
          answer !== null && answeredByUserId !== null && answeredAt !== null
            ? { text: answer, byUserId: answeredByUserId, at: answeredAt }
            : null,
      }),
    );
  }
}
