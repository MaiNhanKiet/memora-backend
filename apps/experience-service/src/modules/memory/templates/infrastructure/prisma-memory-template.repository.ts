import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type memory_templates,
} from '../../../../../generated/prisma/client';
import type { MemoryTemplateStatus } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  MemoryTemplateSampleSectionValue,
  MemoryTemplateThemeValue,
} from '../domain/memory-template.policy';
import type {
  CreateMemoryTemplateOutcome,
  DeleteMemoryTemplateOutcome,
  MemoryTemplatePatch,
  MemoryTemplateRecord,
  MemoryTemplateRepository,
  MemoryTemplateWithUsageRecord,
  NewMemoryTemplate,
  UpdateMemoryTemplateOutcome,
} from '../application/memory-template.repository';

type TemplateWithUsageRow = memory_templates & {
  _count: { memory_cards: number };
};

// Stored JSON was validated by the domain policy before it was written.
function toRecord(row: memory_templates): MemoryTemplateRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? undefined,
    status: row.status as MemoryTemplateStatus,
    sortOrder: row.sort_order,
    theme: row.theme_json as unknown as MemoryTemplateThemeValue,
    sampleSections: Array.isArray(row.sample_sections_json)
      ? (row.sample_sections_json as unknown as MemoryTemplateSampleSectionValue[])
      : [],
    previewAssetKey: row.preview_asset_key ?? undefined,
    backgroundAssetKey: row.background_asset_key ?? undefined,
    kitTemplateId: row.kit_template_id ?? undefined,
    templateVersion: row.template_version,
    createdByUserId: row.created_by_user_id,
    updatedByUserId: row.updated_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRecordWithUsage(
  row: TemplateWithUsageRow,
): MemoryTemplateWithUsageRecord {
  return { ...toRecord(row), usageCount: row._count.memory_cards };
}

function toJson(
  value: MemoryTemplateThemeValue | readonly MemoryTemplateSampleSectionValue[],
): Prisma.InputJsonValue {
  return value as unknown as Prisma.InputJsonValue;
}

/** A new updated_at strictly after the previous one, so the stale check always moves on. */
function nextUpdatedAt(previous: Date): Date {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

const ORDER_BY: Prisma.memory_templatesOrderByWithRelationInput[] = [
  { sort_order: 'asc' },
  { code: 'asc' },
];

@Injectable()
export class PrismaMemoryTemplateRepository implements MemoryTemplateRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    status?: MemoryTemplateStatus,
  ): Promise<readonly MemoryTemplateWithUsageRecord[]> {
    const rows = await this.prisma.memory_templates.findMany({
      where: status ? { status } : {},
      orderBy: ORDER_BY,
      include: { _count: { select: { memory_cards: true } } },
    });
    return rows.map(toRecordWithUsage);
  }

  async listActive(): Promise<readonly MemoryTemplateRecord[]> {
    const rows = await this.prisma.memory_templates.findMany({
      where: { status: 'ACTIVE' },
      orderBy: ORDER_BY,
    });
    return rows.map(toRecord);
  }

  async findById(id: string): Promise<MemoryTemplateRecord | undefined> {
    const row = await this.prisma.memory_templates.findUnique({
      where: { id },
    });
    return row ? toRecord(row) : undefined;
  }

  async findByIds(
    ids: readonly string[],
  ): Promise<readonly MemoryTemplateRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.memory_templates.findMany({
      where: { id: { in: [...ids] } },
    });
    return rows.map(toRecord);
  }

  countUsage(id: string): Promise<number> {
    return this.prisma.memory_cards.count({ where: { template_id: id } });
  }

  async create(input: NewMemoryTemplate): Promise<CreateMemoryTemplateOutcome> {
    // Explicit timestamps (millisecond precision) so expectedUpdatedAt round-trips exactly.
    const now = new Date();
    try {
      const row = await this.prisma.memory_templates.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          status: 'ACTIVE',
          sort_order: input.sortOrder,
          theme_json: toJson(input.theme),
          sample_sections_json: toJson(input.sampleSections),
          preview_asset_key: input.previewAssetKey ?? null,
          background_asset_key: input.backgroundAssetKey ?? null,
          kit_template_id: input.kitTemplateId ?? null,
          template_version: input.templateVersion,
          created_by_user_id: input.actorUserId,
          updated_by_user_id: input.actorUserId,
          created_at: now,
          updated_at: now,
        },
      });
      return { kind: 'created', template: toRecord(row) };
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        return (await this.kitIdTaken(input.kitTemplateId))
          ? { kind: 'kit_id_exists' }
          : { kind: 'code_exists' };
      }
      throw error;
    }
  }

  private async kitIdTaken(kitTemplateId?: string): Promise<boolean> {
    if (!kitTemplateId) return false;
    const count = await this.prisma.memory_templates.count({
      where: { kit_template_id: kitTemplateId },
    });
    return count > 0;
  }

  async update(
    id: string,
    expectedUpdatedAt: Date,
    patch: MemoryTemplatePatch,
    actorUserId: string,
  ): Promise<UpdateMemoryTemplateOutcome> {
    const data: Prisma.memory_templatesUpdateManyMutationInput = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined
        ? { description: patch.description }
        : {}),
      ...(patch.sortOrder !== undefined ? { sort_order: patch.sortOrder } : {}),
      ...(patch.theme !== undefined ? { theme_json: toJson(patch.theme) } : {}),
      ...(patch.sampleSections !== undefined
        ? { sample_sections_json: toJson(patch.sampleSections) }
        : {}),
      ...(patch.previewAssetKey !== undefined
        ? { preview_asset_key: patch.previewAssetKey }
        : {}),
      ...(patch.backgroundAssetKey !== undefined
        ? { background_asset_key: patch.backgroundAssetKey }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.kitTemplateId !== undefined
        ? { kit_template_id: patch.kitTemplateId }
        : {}),
      ...(patch.templateVersion !== undefined
        ? { template_version: patch.templateVersion }
        : {}),
      updated_by_user_id: actorUserId,
      updated_at: nextUpdatedAt(expectedUpdatedAt),
    };
    let row: memory_templates | undefined;
    try {
      [row] = await this.prisma.memory_templates.updateManyAndReturn({
        where: { id, updated_at: expectedUpdatedAt },
        data,
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) return { kind: 'kit_id_exists' };
      throw error;
    }
    if (row) return { kind: 'updated', template: toRecord(row) };
    const exists = await this.prisma.memory_templates.count({ where: { id } });
    return exists > 0 ? { kind: 'stale' } : { kind: 'not_found' };
  }

  deleteOrDeactivate(
    id: string,
    actorUserId: string,
  ): Promise<DeleteMemoryTemplateOutcome> {
    return this.prisma.$transaction(async (tx) => {
      // The row lock waits for a card choosing this template right now (its FK check holds a
      // key-share lock), so the usage count below cannot miss it.
      const [template] = await tx.$queryRaw<{ updated_at: Date }[]>`
        SELECT updated_at FROM memory.memory_templates
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      if (!template) return { kind: 'not_found' } as const;

      const usageCount = await tx.memory_cards.count({
        where: { template_id: id },
      });
      if (usageCount === 0) {
        await tx.memory_templates.delete({ where: { id } });
        return { kind: 'deleted' } as const;
      }
      await tx.memory_templates.update({
        where: { id },
        data: {
          status: 'INACTIVE',
          updated_by_user_id: actorUserId,
          updated_at: nextUpdatedAt(template.updated_at),
        },
      });
      return { kind: 'deactivated', usageCount } as const;
    });
  }
}
