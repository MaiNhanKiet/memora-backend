import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../../platform/audit/infrastructure/audit-event.data';
import {
  readTemplateConfig,
  writeTemplateConfig,
} from '../../shared/domain/template-config';
import type {
  NewTemplate,
  StoredTemplate,
  TemplateChange,
  TemplateRepository,
} from '../application/template.repository';

const WITH_USAGE = {
  _count: { select: { memories: true } },
} satisfies Prisma.memory_templatesInclude;

type TemplateRow = Prisma.memory_templatesGetPayload<{
  include: typeof WITH_USAGE;
}>;

@Injectable()
export class PrismaTemplateRepository implements TemplateRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(templateId: string): Promise<StoredTemplate | undefined> {
    const row = await this.prisma.memory_templates.findUnique({
      where: { id: templateId },
      include: WITH_USAGE,
    });
    return row ? toTemplate(row) : undefined;
  }

  async list(isActive?: boolean): Promise<StoredTemplate[]> {
    const rows = await this.prisma.memory_templates.findMany({
      where: { is_active: isActive },
      include: WITH_USAGE,
      orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toTemplate);
  }

  create(
    { code, name, previewAssetId, sortOrder, ...config }: NewTemplate,
    actorUserId: string,
  ): Promise<StoredTemplate | 'CODE_EXISTS'> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx.memory_templates.createManyAndReturn({
        data: {
          code,
          name,
          preview_asset_id: previewAssetId,
          config: writeTemplateConfig(config) as Prisma.InputJsonObject,
          sort_order: sortOrder,
          created_at: now,
          updated_at: now,
        },
        skipDuplicates: true,
      });
      if (!row) return 'CODE_EXISTS';
      await tx.audit_events.create({
        data: auditEventData({
          actorUserId,
          action: 'MEMORY_TEMPLATE_CREATED',
          entityType: 'memory_templates',
          entityId: row.id,
          changes: { code: [null, code], name: [null, name] },
          createdAt: now,
        }),
      });
      return toTemplate({ ...row, _count: { memories: 0 } });
    });
  }

  update(
    templateId: string,
    change: TemplateChange,
    by: { readonly actorUserId: string; readonly expectedUpdatedAt: Date },
  ): Promise<StoredTemplate | 'NOT_FOUND' | 'STALE'> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM memory.memory_templates WHERE id = ${templateId}::uuid FOR UPDATE`;
      const before = await tx.memory_templates.findUnique({
        where: { id: templateId },
        include: WITH_USAGE,
      });
      if (!before) return 'NOT_FOUND';
      if (before.updated_at.getTime() !== by.expectedUpdatedAt.getTime()) {
        return 'STALE';
      }
      const stored = readTemplateConfig(before.config);
      const { textColor, backgroundColor, slots } = change;
      const isNewConfig = [textColor, backgroundColor, slots].some(
        (value) => value !== undefined,
      );
      const data = {
        name: change.name,
        preview_asset_id: change.previewAssetId,
        config: isNewConfig
          ? (writeTemplateConfig(
              {
                textColor: textColor ?? stored.textColor,
                backgroundColor: backgroundColor ?? stored.backgroundColor,
                slots: slots ?? stored.slots,
              },
              before.config,
            ) as Prisma.InputJsonObject)
          : undefined,
        sort_order: change.sortOrder,
        is_active: change.isActive,
      };
      const changes = changesOf(before, data);
      if (Object.keys(changes).length === 0) return toTemplate(before);
      // Always later than before, so that an older read is seen as old.
      const now = new Date(
        Math.max(Date.now(), before.updated_at.getTime() + 1),
      );
      const row = await tx.memory_templates.update({
        where: { id: templateId },
        data: { ...data, updated_at: now },
        include: WITH_USAGE,
      });
      await tx.audit_events.create({
        data: auditEventData({
          actorUserId: by.actorUserId,
          action: 'MEMORY_TEMPLATE_CHANGED',
          entityType: 'memory_templates',
          entityId: templateId,
          changes,
          createdAt: now,
        }),
      });
      return toTemplate(row);
    });
  }
}

/** Column to [before, after], only of what is different. */
function changesOf(
  before: TemplateRow,
  data: Readonly<Record<string, unknown>>,
): Record<string, [unknown, unknown]> {
  const stored: Readonly<Record<string, unknown>> = { ...before };
  return Object.fromEntries(
    Object.entries(data).flatMap(([column, value]) =>
      value === undefined || isDeepStrictEqual(value, stored[column])
        ? []
        : [[column, [stored[column], value]]],
    ),
  );
}

function toTemplate(row: TemplateRow): StoredTemplate {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    previewAssetId: row.preview_asset_id ?? undefined,
    ...readTemplateConfig(row.config),
    sortOrder: row.sort_order,
    isActive: row.is_active,
    usageCount: row._count.memories,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
