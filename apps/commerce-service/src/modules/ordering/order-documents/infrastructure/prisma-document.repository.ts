import { Injectable } from '@nestjs/common';
import type { OrderDocumentType } from '@app/contracts';
import type { order_documents } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  DocumentRepository,
  StoredDocument,
} from '../application/order-documents.ports';

@Injectable()
export class PrismaDocumentRepository implements DocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(paymentIds: readonly string[]): Promise<StoredDocument[]> {
    const rows = await this.prisma.order_documents.findMany({
      where: { payment_id: { in: [...paymentIds] } },
    });
    return rows.map(toStored);
  }

  async add({
    paymentId,
    type,
    assetId,
  }: Pick<
    StoredDocument,
    'paymentId' | 'type' | 'assetId'
  >): Promise<StoredDocument> {
    await this.prisma.order_documents.createMany({
      data: [{ payment_id: paymentId, document_type: type, asset_id: assetId }],
      skipDuplicates: true,
    });
    return toStored(
      await this.prisma.order_documents.findUniqueOrThrow({
        where: { payment_id: paymentId },
      }),
    );
  }
}

function toStored(row: order_documents): StoredDocument {
  return {
    id: row.id,
    paymentId: row.payment_id,
    type: row.document_type as OrderDocumentType,
    assetId: row.asset_id,
    createdAt: row.created_at,
  };
}
