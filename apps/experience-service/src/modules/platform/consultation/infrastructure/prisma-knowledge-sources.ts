import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { citedDocId } from '../../knowledge/domain/indexed-title';
import {
  KnowledgeSources,
  type CitedDocument,
} from '../application/consultation.ports';

@Injectable()
export class PrismaKnowledgeSources extends KnowledgeSources {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async check(filePaths: string[]): Promise<CitedDocument[] | null> {
    if (filePaths.length === 0) {
      // Nothing says where the text comes from, so it could be from the document on its way out.
      const leaving = await this.prisma.knowledge_documents.findFirst({
        where: { status: { not: 'ACTIVE' }, lightrag_doc_id: { not: null } },
        select: { id: true },
      });
      return leaving === null ? [] : null;
    }
    const ids = [...new Set(filePaths.map(citedDocId))];
    const rows = await this.prisma.knowledge_documents.findMany({
      where: {
        status: 'ACTIVE',
        lightrag_doc_id: { in: ids.filter((id) => id !== undefined) },
      },
      select: { id: true, title: true, lightrag_doc_id: true },
    });
    const byDocId = new Map(rows.map((row) => [row.lightrag_doc_id, row]));
    const cited: CitedDocument[] = [];
    for (const id of ids) {
      const row = id === undefined ? undefined : byDocId.get(id);
      if (row === undefined) return null;
      cited.push({ documentId: row.id, title: row.title });
    }
    return cited;
  }

  async titles(documentIds: string[]): Promise<Map<string, string>> {
    if (documentIds.length === 0) return new Map();
    const rows = await this.prisma.knowledge_documents.findMany({
      where: { id: { in: [...new Set(documentIds)] } },
      select: { id: true, title: true },
    });
    return new Map(rows.map(({ id, title }) => [id, title]));
  }
}
