import { Injectable } from '@nestjs/common';
import type {
  KnowledgeDocumentStatus,
  KnowledgeFailureReason,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../audit/infrastructure/audit-event.data';
import type {
  DocumentFilter,
  KnowledgeDocumentRepository,
  StatusChange,
  StoredDocument,
} from '../application/knowledge-document.repository';

type Transaction = Prisma.TransactionClient;

const ENTITY = 'knowledge_documents';
const FAILED = 'KNOWLEDGE_DOCUMENT_FAILED';
const WITH_FILE = { assets: true } satisfies Prisma.knowledge_documentsInclude;

type Row = Prisma.knowledge_documentsGetPayload<{ include: typeof WITH_FILE }>;

/**
 * Every change is one UPDATE that names the status, and in the steps of the worker also the id in the
 * index, it expects. Of two that come at once the second then changes nothing.
 */
@Injectable()
export class PrismaKnowledgeDocumentRepository implements KnowledgeDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(documentId: string): Promise<StoredDocument | undefined> {
    const row = await this.prisma.knowledge_documents.findUnique({
      where: { id: documentId },
      include: WITH_FILE,
    });
    return row ? toDocument(row) : undefined;
  }

  async list(
    { status, search }: DocumentFilter,
    page: number,
    limit: number,
  ): Promise<{ items: StoredDocument[]; total: number }> {
    const where: Prisma.knowledge_documentsWhereInput = {
      status,
      ...(search && {
        title: {
          // Prisma puts it into LIKE as it is.
          contains: search.replace(/[\\%_]/g, '\\$&'),
          mode: 'insensitive',
        },
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.knowledge_documents.findMany({
        where,
        include: WITH_FILE,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.knowledge_documents.count({ where }),
    ]);
    return { items: rows.map(toDocument), total };
  }

  async isFileUsed(assetId: string): Promise<boolean> {
    return isUsed(this.prisma, assetId);
  }

  async inUseOfSize(sizeBytes: number): Promise<StoredDocument[]> {
    const rows = await this.prisma.knowledge_documents.findMany({
      where: {
        status: { in: ['PROCESSING', 'ACTIVE'] },
        assets: { size_bytes: sizeBytes },
      },
      include: WITH_FILE,
    });
    return rows.map(toDocument);
  }

  async failureReasons(
    documentIds: readonly string[],
  ): Promise<Map<string, KnowledgeFailureReason>> {
    if (documentIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { id: string; reason: KnowledgeFailureReason }[]
    >`
      SELECT DISTINCT ON (entity_id) entity_id AS id, changes ->> 'reason' AS reason
      FROM platform.audit_events
      WHERE entity_type = ${ENTITY} AND entity_id = ANY(${[...documentIds]}::uuid[])
        AND action = ${FAILED}
      ORDER BY entity_id, created_at DESC`;
    return new Map(rows.map(({ id, reason }) => [id, reason]));
  }

  create({
    title,
    assetId,
    actorUserId,
  }: {
    readonly title: string;
    readonly assetId: string;
    readonly actorUserId: string;
  }): Promise<StoredDocument | 'FILE_USED' | 'FILE_GONE'> {
    return this.prisma.$transaction(async (tx) => {
      // The second of two calls with this file waits here and then finds the document of the first.
      const files = await tx.$queryRaw<unknown[]>`
        SELECT 1 FROM platform.assets
        WHERE id = ${assetId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (files.length === 0) return 'FILE_GONE';
      if (await isUsed(tx, assetId)) return 'FILE_USED';
      const now = new Date();
      const row = await tx.knowledge_documents.create({
        data: {
          title,
          asset_id: assetId,
          status: 'PROCESSING',
          uploaded_by_user_id: actorUserId,
          created_at: now,
          updated_at: now,
        },
        include: WITH_FILE,
      });
      await record(tx, row.id, 'KNOWLEDGE_DOCUMENT_ADDED', now, {
        actorUserId,
        changes: { title: [null, title], status: [null, 'PROCESSING'] },
      });
      return toDocument(row);
    });
  }

  change(
    documentId: string,
    { action, from, to }: StatusChange,
    actorUserId: string,
  ): Promise<StoredDocument | 'NOT_FOUND' | 'WRONG_STATUS'> {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<
        { status: KnowledgeDocumentStatus }[]
      >`
        SELECT status FROM platform.knowledge_documents
        WHERE id = ${documentId}::uuid FOR UPDATE`;
      if (!current) return 'NOT_FOUND';
      if (!from.includes(current.status)) return 'WRONG_STATUS';
      const now = new Date();
      const row = await tx.knowledge_documents.update({
        where: { id: documentId },
        data: { status: to, updated_at: now },
        include: WITH_FILE,
      });
      await record(tx, documentId, action, now, {
        actorUserId,
        changes: { status: [current.status, to] },
      });
      return toDocument(row);
    });
  }

  async claim(
    documentId: string,
    before: string | undefined,
    lightragDocId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.knowledge_documents.updateMany({
      where: {
        id: documentId,
        status: 'PROCESSING',
        lightrag_doc_id: before ?? null,
      },
      data: { lightrag_doc_id: lightragDocId, updated_at: new Date() },
    });
    return count === 1;
  }

  finish(documentId: string, lightragDocId: string): Promise<boolean> {
    return this.end(documentId, lightragDocId, {
      action: 'KNOWLEDGE_DOCUMENT_INDEXED',
      to: 'ACTIVE',
    });
  }

  fail(
    documentId: string,
    lightragDocId: string | undefined,
    reason: KnowledgeFailureReason,
  ): Promise<boolean> {
    return this.end(documentId, lightragDocId, {
      action: FAILED,
      to: 'FAILED',
      reason,
    });
  }

  async forget(documentId: string, lightragDocId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.knowledge_documents.updateMany({
        where: {
          id: documentId,
          status: { in: ['INACTIVE', 'FAILED'] },
          lightrag_doc_id: lightragDocId,
        },
        data: { lightrag_doc_id: null, updated_at: now },
      });
      if (count === 0) return;
      await record(tx, documentId, 'KNOWLEDGE_DOCUMENT_UNINDEXED', now);
    });
  }

  async unfinished(before: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.knowledge_documents.findMany({
      where: {
        updated_at: { lt: before },
        OR: [
          { status: 'PROCESSING' },
          {
            status: { in: ['INACTIVE', 'FAILED'] },
            lightrag_doc_id: { not: null },
          },
        ],
      },
      orderBy: { updated_at: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  /** The end of PROCESSING, in the name of the system. */
  private end(
    documentId: string,
    lightragDocId: string | undefined,
    {
      action,
      to,
      reason,
    }: {
      readonly action: string;
      readonly to: KnowledgeDocumentStatus;
      readonly reason?: KnowledgeFailureReason;
    },
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.knowledge_documents.updateMany({
        where: {
          id: documentId,
          status: 'PROCESSING',
          lightrag_doc_id: lightragDocId ?? null,
        },
        data: { status: to, updated_at: now },
      });
      if (count === 0) return false;
      await record(tx, documentId, action, now, {
        changes: { status: ['PROCESSING', to], ...(reason && { reason }) },
      });
      return true;
    });
  }
}

async function isUsed(
  db: Pick<Transaction, 'knowledge_documents'>,
  assetId: string,
): Promise<boolean> {
  const found = await db.knowledge_documents.findFirst({
    where: { asset_id: assetId },
    select: { id: true },
  });
  return found !== null;
}

async function record(
  tx: Transaction,
  documentId: string,
  action: string,
  createdAt: Date,
  more: { actorUserId?: string; changes?: Record<string, unknown> } = {},
): Promise<void> {
  await tx.audit_events.create({
    data: auditEventData({
      ...more,
      action,
      entityType: ENTITY,
      entityId: documentId,
      createdAt,
    }),
  });
}

function toDocument({ assets: file, ...row }: Row): StoredDocument {
  return {
    id: row.id,
    title: row.title,
    status: row.status as KnowledgeDocumentStatus,
    lightragDocId: row.lightrag_doc_id ?? undefined,
    file: {
      assetId: file.id,
      storageKey: file.storage_key,
      fileName: file.file_name,
      mimeType: file.mime_type,
      sizeBytes: Number(file.size_bytes),
    },
    uploadedByUserId: row.uploaded_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
