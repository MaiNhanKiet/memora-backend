import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  Prisma,
  type lightrag_knowledge_documents,
} from '../../../../../generated/prisma/client';
import {
  KnowledgeDocumentDuplicateError,
  type KnowledgeDocumentFilter,
  type KnowledgeDocumentPatch,
  type KnowledgeDocumentRepository,
  type KnowledgeDocumentTx,
  type NewKnowledgeDocument,
} from '../application/knowledge-document.repository';
import { KNOWLEDGE_DEFAULT_WORKSPACE } from '../application/knowledge.config';
import {
  fromDbIngestionStatus,
  fromDbStatus,
  toDbIngestionStatus,
  toDbStatus,
  type KnowledgeDocumentRecord,
} from '../domain/knowledge-document';

const REQUEST_SEQ = 'requestSeq';

type Client = Prisma.TransactionClient;

@Injectable()
export class PrismaKnowledgeDocumentRepository implements KnowledgeDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<KnowledgeDocumentRecord | undefined> {
    const row = await this.prisma.lightrag_knowledge_documents.findUnique({
      where: { id },
    });
    return row === null ? undefined : toRecord(row);
  }

  async list(
    filter: KnowledgeDocumentFilter,
    page: number,
    limit: number,
  ): Promise<{ items: KnowledgeDocumentRecord[]; total: number }> {
    const where: Prisma.lightrag_knowledge_documentsWhereInput = {
      ...(filter.status === undefined
        ? {}
        : { status: toDbStatus(filter.status) }),
      ...(filter.documentType === undefined
        ? {}
        : { document_type: filter.documentType }),
      ...(filter.documentKey === undefined
        ? {}
        : { document_key: filter.documentKey }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.lightrag_knowledge_documents.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lightrag_knowledge_documents.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  withKeyLock<T>(
    documentKey: string,
    work: (tx: KnowledgeDocumentTx) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (client) => {
      await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`memora.knowledge.${documentKey}`}, 0))`;
      return work(new PrismaKnowledgeDocumentTx(client));
    });
  }
}

class PrismaKnowledgeDocumentTx implements KnowledgeDocumentTx {
  constructor(private readonly client: Client) {}

  async findById(id: string): Promise<KnowledgeDocumentRecord | undefined> {
    const row = await this.client.lightrag_knowledge_documents.findUnique({
      where: { id },
    });
    return row === null ? undefined : toRecord(row);
  }

  async findActiveOfKey(
    documentKey: string,
  ): Promise<KnowledgeDocumentRecord | undefined> {
    const row = await this.client.lightrag_knowledge_documents.findFirst({
      where: { document_key: documentKey, status: toDbStatus('ACTIVE') },
      orderBy: { version_no: 'desc' },
    });
    return row === null ? undefined : toRecord(row);
  }

  async listActiveOfKey(
    documentKey: string,
  ): Promise<KnowledgeDocumentRecord[]> {
    const rows = await this.client.lightrag_knowledge_documents.findMany({
      where: { document_key: documentKey, status: toDbStatus('ACTIVE') },
      orderBy: { version_no: 'asc' },
    });
    return rows.map(toRecord);
  }

  async lastVersionNo(documentKey: string): Promise<number> {
    const result = await this.client.lightrag_knowledge_documents.aggregate({
      where: { document_key: documentKey },
      _max: { version_no: true },
    });
    return result._max.version_no ?? 0;
  }

  async insert(input: NewKnowledgeDocument): Promise<KnowledgeDocumentRecord> {
    try {
      const row = await this.client.lightrag_knowledge_documents.create({
        data: {
          id: input.id,
          document_key: input.documentKey,
          version_no: input.versionNo,
          title: input.title,
          document_type: input.documentType,
          source_asset_key: input.sourceAssetKey,
          checksum: input.checksum,
          uploaded_by_user_id: input.uploadedByUserId,
          status: toDbStatus('DRAFT'),
          ingestion_status: toDbIngestionStatus('NOT_STARTED'),
          lightrag_workspace: KNOWLEDGE_DEFAULT_WORKSPACE,
          ...(input.supersedesDocumentId === undefined
            ? {}
            : { supersedes_document_id: input.supersedesDocumentId }),
        },
      });
      return toRecord(row);
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new KnowledgeDocumentDuplicateError();
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: KnowledgeDocumentPatch,
  ): Promise<KnowledgeDocumentRecord> {
    const data: Prisma.lightrag_knowledge_documentsUpdateInput = {};
    if (patch.status !== undefined) {
      data.status = toDbStatus(patch.status);
    }
    if (patch.ingestionStatus !== undefined) {
      data.ingestion_status = toDbIngestionStatus(patch.ingestionStatus);
    }
    if (patch.lastIngestionError !== undefined) {
      data.last_ingestion_error = patch.lastIngestionError;
    }
    if (patch.reviewedByUserId !== undefined) {
      data.reviewed_by_user_id = patch.reviewedByUserId;
    }
    if (patch.reviewedAt !== undefined) {
      data.reviewed_at = patch.reviewedAt;
    }
    if (patch.activatedAt !== undefined) {
      data.activated_at = patch.activatedAt;
    }
    if (patch.deactivatedAt !== undefined) {
      data.deactivated_at = patch.deactivatedAt;
    }
    if (patch.indexedAt !== undefined) {
      data.indexed_at = patch.indexedAt;
    }
    if (patch.lightragDocId !== undefined) {
      data.lightrag_doc_id = patch.lightragDocId;
    }
    if (patch.lightragWorkspace !== undefined) {
      data.lightrag_workspace = patch.lightragWorkspace;
    }
    if (patch.requestSeq !== undefined) {
      const current = await this.client.lightrag_knowledge_documents.findUnique(
        {
          where: { id },
          select: { index_config_json: true },
        },
      );
      data.index_config_json = {
        ...configObject(current?.index_config_json),
        [REQUEST_SEQ]: patch.requestSeq,
      };
    }
    const row = await this.client.lightrag_knowledge_documents.update({
      where: { id },
      data,
    });
    return toRecord(row);
  }
}

function configObject(value: Prisma.JsonValue | null | undefined): {
  [key: string]: Prisma.JsonValue | undefined;
} {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : {};
}

function toRecord(row: lightrag_knowledge_documents): KnowledgeDocumentRecord {
  const seq = configObject(row.index_config_json)[REQUEST_SEQ];
  return {
    id: row.id,
    documentKey: row.document_key,
    versionNo: row.version_no,
    title: row.title,
    documentType: row.document_type ?? undefined,
    sourceAssetKey: row.source_asset_key,
    checksum: row.checksum,
    status: fromDbStatus(row.status),
    ingestionStatus: fromDbIngestionStatus(row.ingestion_status),
    lastIngestionError: row.last_ingestion_error ?? undefined,
    uploadedByUserId: row.uploaded_by_user_id,
    reviewedByUserId: row.reviewed_by_user_id ?? undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    activatedAt: row.activated_at ?? undefined,
    deactivatedAt: row.deactivated_at ?? undefined,
    indexedAt: row.indexed_at ?? undefined,
    createdAt: row.created_at,
    supersedesDocumentId: row.supersedes_document_id ?? undefined,
    lightragDocId: row.lightrag_doc_id ?? undefined,
    lightragWorkspace: row.lightrag_workspace,
    requestSeq: typeof seq === 'number' ? seq : 0,
  };
}
