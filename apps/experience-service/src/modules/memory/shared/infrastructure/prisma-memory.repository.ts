import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import type { MemoryStatus } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../../platform/audit/infrastructure/audit-event.data';
import type {
  ContentChange,
  ContentSaved,
  MemoryRepository,
  StoredMemory,
} from '../application/memory.repository';
import {
  fileIdsOf,
  onlyRemoves,
  revisionOf,
  type StoredContent,
} from '../domain/memory-content';
import {
  readTemplateConfig,
  readTemplateCopy,
  writeTemplateCopy,
} from '../domain/template-config';

type Transaction = Prisma.TransactionClient;

const WITH_TEMPLATE = {
  memory_templates: true,
} satisfies Prisma.memoriesInclude;

type MemoryRow = Prisma.memoriesGetPayload<{ include: typeof WITH_TEMPLATE }>;

/** The audit log says that something changed, never to what (MEM-05). */
@Injectable()
export class PrismaMemoryRepository implements MemoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(memoryId: string): Promise<StoredMemory | undefined> {
    const row = await this.prisma.memories.findUnique({
      where: { id: memoryId },
      include: WITH_TEMPLATE,
    });
    return row ? toMemory(row) : undefined;
  }

  async listByRings(
    ringItemIds: readonly string[],
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: StoredMemory[]; readonly total: number }> {
    const where = { ring_item_id: { in: [...ringItemIds] } };
    const [rows, total] = await Promise.all([
      this.prisma.memories.findMany({
        where,
        include: WITH_TEMPLATE,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        ...page,
      }),
      this.prisma.memories.count({ where }),
    ]);
    return { items: rows.map(toMemory), total };
  }

  async listShared(
    limit: number,
  ): Promise<{ readonly id: string; readonly ringItemId: string }[]> {
    const rows = await this.prisma.memories.findMany({
      where: { status: 'ACTIVE', pin_hash: { not: null } },
      select: { id: true, ring_item_id: true },
      orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map(({ id, ring_item_id }) => ({
      id,
      ringItemId: ring_item_id,
    }));
  }

  saveContent(change: ContentChange): Promise<ContentSaved> {
    const { memoryId, actorUserId, templateId, templateCopy, content } = change;
    return this.prisma.$transaction(async (tx): Promise<ContentSaved> => {
      // A file belongs to one person, so two memories that want the same one come here after each other.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('memory.files:' || ${actorUserId}, 0))`;
      const before = await lockMemory(tx, memoryId);
      if (!before) return { outcome: 'NOT_FOUND' };
      const isNewTemplate = templateCopy !== undefined;
      if (
        before.status === 'DISABLED' &&
        (isNewTemplate || !onlyRemoves(before.content, content))
      ) {
        return { outcome: 'DISABLED' };
      }
      const revision = revisionOf(before.template?.id, before.content);
      if (revision !== change.expectedRevision) return { outcome: 'CHANGED' };
      if (isNewTemplate && !(await isActive(tx, templateId))) {
        return { outcome: 'TEMPLATE_NOT_ACTIVE' };
      }
      const oldFiles = fileIdsOf(before.content);
      const files = fileIdsOf(content);
      const added = files.filter((id) => !oldFiles.includes(id));
      if (!(await areFree(tx, added, memoryId))) {
        return { outcome: 'FILE_TAKEN' };
      }
      const now = new Date();
      const row = await tx.memories.update({
        where: { id: memoryId },
        data: {
          memory_template_id: templateId,
          template_copy:
            templateCopy &&
            (writeTemplateCopy(templateCopy) as Prisma.InputJsonObject),
          content,
          updated_at: now,
        },
        include: WITH_TEMPLATE,
      });
      const isNewContent =
        revisionOf(templateId, before.content) !==
        revisionOf(templateId, content);
      for (const action of [
        ...(isNewTemplate ? ['MEMORY_TEMPLATE_CHOSEN'] : []),
        ...(isNewContent ? ['MEMORY_CONTENT_CHANGED'] : []),
      ]) {
        await record(tx, memoryId, action, actorUserId, now);
      }
      const unusedFiles = await giveUpFiles(tx, {
        ids: oldFiles.filter(
          (id) => !files.includes(id) && change.removableFileIds.includes(id),
        ),
        ownerUserId: actorUserId,
        memoryId,
        now,
      });
      return { outcome: 'SAVED', memory: toMemory(row), unusedFiles };
    });
  }

  async keepFiles(assetIds: readonly string[]): Promise<void> {
    await this.prisma.assets.updateMany({
      where: { id: { in: [...assetIds] } },
      data: { deleted_at: null },
    });
  }

  setSignature(
    memoryId: string,
    isVisible: boolean,
    actorUserId: string,
  ): Promise<StoredMemory | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const before = await lockMemory(tx, memoryId);
      if (!before || before.status === 'DISABLED') return undefined;
      if (before.showsSignature === isVisible) return before;
      const now = new Date();
      const row = await tx.memories.update({
        where: { id: memoryId },
        data: { show_signature: isVisible, updated_at: now },
        include: WITH_TEMPLATE,
      });
      const action = isVisible
        ? 'MEMORY_SIGNATURE_SHOWN'
        : 'MEMORY_SIGNATURE_HIDDEN';
      await record(tx, memoryId, action, actorUserId, now);
      return toMemory(row);
    });
  }

  setPin(
    memoryId: string,
    pinHash: string | null,
    actorUserId: string,
  ): Promise<StoredMemory | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const before = await lockMemory(tx, memoryId);
      if (before?.status !== 'ACTIVE') return undefined;
      if (pinHash === null && before.pinHash === undefined) return before;
      const now = new Date();
      const row = await tx.memories.update({
        where: { id: memoryId },
        data: { pin_hash: pinHash, updated_at: now },
        include: WITH_TEMPLATE,
      });
      const action =
        pinHash === null
          ? 'MEMORY_PIN_REMOVED'
          : before.pinHash === undefined
            ? 'MEMORY_PIN_SET'
            : 'MEMORY_PIN_CHANGED';
      await record(tx, memoryId, action, actorUserId, now);
      return toMemory(row);
    });
  }
}

async function lockMemory(
  tx: Transaction,
  memoryId: string,
): Promise<StoredMemory | undefined> {
  await tx.$queryRaw`SELECT 1 FROM memory.memories WHERE id = ${memoryId}::uuid FOR UPDATE`;
  const row = await tx.memories.findUnique({
    where: { id: memoryId },
    include: WITH_TEMPLATE,
  });
  return row ? toMemory(row) : undefined;
}

/** Whoever switches it off waits until this choice is saved. */
async function isActive(tx: Transaction, templateId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ isActive: boolean }[]>`
    SELECT is_active AS "isActive" FROM memory.memory_templates
    WHERE id = ${templateId}::uuid FOR SHARE`;
  return rows[0]?.isActive ?? false;
}

/** Stored, and in no other memory. */
async function areFree(
  tx: Transaction,
  assetIds: readonly string[],
  memoryId: string,
): Promise<boolean> {
  if (assetIds.length === 0) return true;
  const stored = await tx.assets.count({
    where: { id: { in: [...assetIds] }, deleted_at: null },
  });
  if (stored !== assetIds.length) return false;
  return (await usedElsewhere(tx, assetIds, memoryId)).size === 0;
}

async function usedElsewhere(
  tx: Transaction,
  assetIds: readonly string[],
  memoryId: string,
): Promise<Set<string>> {
  const rows = await tx.$queryRaw<{ value: string }[]>`
    SELECT DISTINCT item.value
    FROM memory.memories m, jsonb_each_text(m.content) AS item
    WHERE m.id <> ${memoryId}::uuid
      AND item.value IN (${Prisma.join([...assetIds])})`;
  return new Set(rows.map(({ value }) => value));
}

/** In the transaction, so that nobody can put one of them into another memory before it is deleted. */
async function giveUpFiles(
  tx: Transaction,
  {
    ids,
    ownerUserId,
    memoryId,
    now,
  }: {
    readonly ids: readonly string[];
    readonly ownerUserId: string;
    readonly memoryId: string;
    readonly now: Date;
  },
): Promise<{ id: string; storageKey: string }[]> {
  if (ids.length === 0) return [];
  const used = await usedElsewhere(tx, ids, memoryId);
  const rows = await tx.assets.updateManyAndReturn({
    where: {
      id: { in: ids.filter((id) => !used.has(id)) },
      uploaded_by_user_id: ownerUserId,
      deleted_at: null,
    },
    data: { deleted_at: now },
    select: { id: true, storage_key: true },
  });
  return rows.map(({ id, storage_key }) => ({ id, storageKey: storage_key }));
}

async function record(
  tx: Transaction,
  memoryId: string,
  action: string,
  actorUserId: string,
  createdAt: Date,
): Promise<void> {
  await tx.audit_events.create({
    data: auditEventData({
      actorUserId,
      action,
      entityType: 'memories',
      entityId: memoryId,
      createdAt,
    }),
  });
}

function toMemory(row: MemoryRow): StoredMemory {
  const { memory_templates: template } = row;
  const copy = readTemplateCopy(row.template_copy);
  return {
    id: row.id,
    ringItemId: row.ring_item_id,
    status: row.status as MemoryStatus,
    template: template
      ? {
          id: template.id,
          code: template.code,
          previewAssetId: template.preview_asset_id ?? undefined,
          ...copy,
        }
      : undefined,
    hasNewerTemplate:
      template?.is_active === true &&
      !isDeepStrictEqual(copy, {
        name: template.name,
        ...readTemplateConfig(template.config),
      }),
    // The CHECK of the column: always an object.
    content: row.content as StoredContent,
    showsSignature: row.show_signature,
    pinHash: row.pin_hash ?? undefined,
    activatedAt: row.activated_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
