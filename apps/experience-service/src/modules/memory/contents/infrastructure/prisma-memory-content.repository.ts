import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  memory_contents,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  MemoryContentRecord,
  MemoryContentRepository,
  ReplaceMemoryContentItemInput,
} from '../application/memory-content.repository';

function toMemoryContentRecord(row: memory_contents): MemoryContentRecord {
  return {
    id: row.id,
    memoryCardId: row.memory_card_id,
    contentType: row.content_type,
    title: row.title ?? undefined,
    textContent: row.text_content ?? undefined,
    assetKey: row.asset_key ?? undefined,
    sortOrder: row.sort_order,
    status: row.status,
    layoutJson: row.layout_json ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function selectVisibleContents(
  client: Prisma.TransactionClient,
  cardId: string,
) {
  return client.memory_contents.findMany({
    where: {
      memory_card_id: cardId,
      status: { in: ['ACTIVE', 'HIDDEN'] },
      deleted_at: null,
    },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
  });
}

@Injectable()
export class PrismaMemoryContentRepository implements MemoryContentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listContentsByCardId(
    cardId: string,
  ): Promise<readonly MemoryContentRecord[]> {
    const rows = await selectVisibleContents(this.prisma, cardId);
    return rows.map(toMemoryContentRecord);
  }

  async readOwnerContents(
    cardId: string,
    customerIdentityId: string,
    pinHash?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [card] = await tx.$queryRaw<{ revision: string }[]>`
        SELECT (extract(epoch FROM updated_at) * 1000000)::bigint::text AS revision
        FROM memory.memory_cards
        WHERE id = ${cardId}::uuid
          AND owner_customer_identity_id = ${customerIdentityId}::uuid
          AND deleted_at IS NULL
          AND status IN ('PENDING', 'ACTIVE')
          AND pin_hash IS NOT DISTINCT FROM ${pinHash ?? null}::text
        FOR SHARE
      `;
      if (!card) return undefined;
      const rows = await selectVisibleContents(tx, cardId);
      return {
        revision: card.revision,
        items: rows.map(toMemoryContentRecord),
      };
    });
  }

  async replaceContents(
    cardId: string,
    customerIdentityId: string,
    expectedRevision: string,
    items: readonly ReplaceMemoryContentItemInput[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [card] = await tx.$queryRaw<{ revision: string }[]>`
        UPDATE memory.memory_cards
        SET updated_at = greatest(clock_timestamp(), updated_at + interval '1 microsecond')
        WHERE id = ${cardId}::uuid
          AND owner_customer_identity_id = ${customerIdentityId}::uuid
          AND deleted_at IS NULL
          AND status IN ('PENDING', 'ACTIVE')
          AND (extract(epoch FROM updated_at) * 1000000)::bigint::text = ${expectedRevision}
        RETURNING (extract(epoch FROM updated_at) * 1000000)::bigint::text AS revision
      `;
      if (!card) return undefined;
      await tx.memory_contents.updateMany({
        where: {
          memory_card_id: cardId,
          deleted_at: null,
        },
        data: {
          status: 'DELETED',
          deleted_at: new Date(),
        },
      });

      const createdItems: memory_contents[] = [];
      for (const item of items) {
        const created = await tx.memory_contents.create({
          data: {
            memory_card_id: cardId,
            content_type: item.contentType,
            title: item.title ?? null,
            text_content: item.textContent ?? null,
            asset_key: item.assetKey ?? null,
            sort_order: item.sortOrder,
            status: item.status ?? 'ACTIVE',
            created_by_customer_identity_id: customerIdentityId,
            layout_json: item.layoutJson
              ? (JSON.parse(item.layoutJson) as Prisma.InputJsonValue)
              : undefined,
          },
        });
        createdItems.push(created);
      }

      return {
        revision: card.revision,
        items: createdItems.map(toMemoryContentRecord),
      };
    });
  }
}
