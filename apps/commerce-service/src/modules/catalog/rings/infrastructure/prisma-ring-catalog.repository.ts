import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type ring_templates,
  type ring_variants,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  readGeometrySchema,
  readGeometrySpec,
  readStoneRules,
  readStoneRulesOverride,
} from '../../../shared/ring-configuration';
import {
  CatalogKeyExistsError,
  CatalogRowChangedError,
} from '../../shared/application/catalog-errors';
import {
  isPrismaError,
  sameMoment,
  versionedUpdate,
} from '../../shared/infrastructure/versioned-update';
import {
  TemplateChangedError,
  VariantDuplicateError,
  type NewVariant,
  type RingCatalogRepository,
  type StoredTemplate,
  type StoredVariant,
  type TemplateSave,
  type TemplateValues,
  type VariantSave,
  type VariantValues,
} from '../application/ring-catalog.repository';
import { ringIdentity } from '../domain/ring-identity';

/** 200 variants with their geometry, on a busy database. */
const TRANSACTION = { maxWait: 5_000, timeout: 15_000 };

@Injectable()
export class PrismaRingCatalogRepository implements RingCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findTemplate(id: string): Promise<StoredTemplate | null> {
    const row = await this.prisma.ring_templates.findUnique({ where: { id } });
    return row && toStoredTemplate(row);
  }

  async findVariant(id: string): Promise<StoredVariant | null> {
    const row = await this.prisma.ring_variants.findUnique({ where: { id } });
    return row && toStoredVariant(row);
  }

  async activeVariants(templateId: string): Promise<StoredVariant[]> {
    const rows = await this.prisma.ring_variants.findMany({
      where: { template_id: templateId, is_active: true },
      orderBy: { sku: 'asc' },
    });
    return rows.map(toStoredVariant);
  }

  async stoneTypeCodes(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.gemstone_types.findMany({
      select: { code: true },
    });
    return new Set(rows.map(({ code }) => code));
  }

  async activeChoices(ids: readonly string[]): Promise<ReadonlySet<string>> {
    const args = {
      where: { id: { in: [...new Set(ids)] }, is_active: true },
      select: { id: true },
    };
    const [materials, sizes] = await Promise.all([
      this.prisma.materials.findMany(args),
      this.prisma.ring_sizes.findMany(args),
    ]);
    return new Set([...materials, ...sizes].map(({ id }) => id));
  }

  async takenSkus(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.ring_variants.findMany({
      where: { sku: { in: [...skus] } },
      select: { sku: true },
    });
    return new Set(rows.map(({ sku }) => sku));
  }

  async createTemplate(
    template: TemplateValues & { readonly code: string },
  ): Promise<string> {
    try {
      const { id } = await this.prisma.ring_templates.create({
        data: {
          ...toTemplateColumns(template),
          code: template.code,
          is_active: false,
        } as Prisma.ring_templatesUncheckedCreateInput,
        select: { id: true },
      });
      return id;
    } catch (error: unknown) {
      // `code` is the only unique column.
      if (isPrismaError(error, 'P2002')) throw new CatalogKeyExistsError();
      throw error;
    }
  }

  saveTemplate(save: TemplateSave): Promise<void> {
    const { template, changes, checkedVariants, actorUserId } = save;
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTemplate(tx, template))) {
        throw new CatalogRowChangedError();
      }
      if (checkedVariants)
        await requireSameVariants(tx, template.id, checkedVariants);
      await tx.ring_templates.update({
        where: { id: template.id },
        data: {
          ...toTemplateColumns(changes),
          is_active: changes.isActive,
          updated_at: new Date(),
        },
      });
      if (
        changes.isActive !== undefined &&
        changes.isActive !== template.isActive
      ) {
        await recordAudit(tx, {
          actorUserId,
          action: changes.isActive
            ? 'TEMPLATE_PUBLISHED'
            : 'TEMPLATE_UNPUBLISHED',
          entityType: 'ring_templates',
          entityId: template.id,
          changes: { is_active: [template.isActive, changes.isActive] },
        });
      }
    }, TRANSACTION);
  }

  async createVariants(
    template: StoredTemplate,
    variants: readonly NewVariant[],
  ): Promise<string[]> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await lockTemplate(tx, template))) {
          throw new TemplateChangedError();
        }
        await requireDifferentBlanks(tx, template, variants);
        const created = await tx.ring_variants.createManyAndReturn({
          data: variants.map(
            (variant) =>
              ({
                ...toVariantColumns(variant),
                template_id: template.id,
                material_id: variant.materialId,
                ring_size_id: variant.ringSizeId,
                sku: variant.sku,
              }) as Prisma.ring_variantsCreateManyInput,
          ),
          select: { id: true, sku: true },
        });
        const ids = new Map(created.map(({ id, sku }) => [sku, id]));
        return variants.map(({ sku }) => ids.get(sku) as string);
      }, TRANSACTION);
    } catch (error: unknown) {
      // `sku` is the only unique column.
      if (isPrismaError(error, 'P2002')) throw new CatalogKeyExistsError();
      throw error;
    }
  }

  saveVariant(save: VariantSave): Promise<void> {
    const { variant, changes, checkedAgainst } = save;
    return this.prisma.$transaction(async (tx) => {
      if (checkedAgainst) {
        if (!(await lockTemplate(tx, checkedAgainst))) {
          throw new TemplateChangedError();
        }
        await requireDifferentBlanks(
          tx,
          checkedAgainst,
          [{ ...variant, ...changes }],
          variant.id,
        );
      }
      await versionedUpdate(
        tx.ring_variants.update({
          where: { id: variant.id, updated_at: sameMoment(variant.updatedAt) },
          data: { ...toVariantColumns(changes), updated_at: new Date() },
          select: { id: true },
        }),
        () => tx.ring_variants.findUnique({ where: { id: variant.id } }),
      );
    }, TRANSACTION);
  }
}

/**
 * Changes of a template and of its variants run one after the other: each is checked against the
 * other outside the transaction. False: the template is not the one that was read.
 */
async function lockTemplate(
  tx: Prisma.TransactionClient,
  { id, updatedAt }: StoredTemplate,
): Promise<boolean> {
  await tx.$queryRaw`
    SELECT id FROM catalog.ring_templates WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
  const row = await tx.ring_templates.findUnique({
    where: { id, updated_at: sameMoment(updatedAt) },
    select: { id: true },
  });
  return row !== null;
}

async function requireSameVariants(
  tx: Prisma.TransactionClient,
  templateId: string,
  checked: readonly StoredVariant[],
): Promise<void> {
  const rows = await tx.ring_variants.findMany({
    where: { template_id: templateId, is_active: true },
    select: { id: true, updated_at: true },
  });
  const now = new Map(rows.map((row) => [row.id, row.updated_at.getTime()]));
  if (
    now.size !== checked.length ||
    checked.some(({ id, updatedAt }) => now.get(id) !== updatedAt.getTime())
  ) {
    throw new CatalogRowChangedError();
  }
}

/** Also among themselves, and also against the variants that are switched off. */
async function requireDifferentBlanks(
  tx: Prisma.TransactionClient,
  template: StoredTemplate,
  variants: readonly NewVariant[],
  ownId?: string,
): Promise<void> {
  const existing = await tx.ring_variants.findMany({
    where: {
      template_id: template.id,
      material_id: { in: [...new Set(variants.map((v) => v.materialId))] },
      ring_size_id: { in: [...new Set(variants.map((v) => v.ringSizeId))] },
      id: { not: ownId },
    },
  });
  const identity = (variant: NewVariant) =>
    ringIdentity({
      ...variant,
      glbAssetId: variant.glbAssetId ?? template.glbAssetId,
    });
  const skus = new Map(
    existing
      .map(toStoredVariant)
      .map((variant) => [identity(variant), variant.sku]),
  );
  const duplicates = variants.flatMap((variant, index) => {
    const key = identity(variant);
    const otherSku = skus.get(key);
    if (otherSku !== undefined) return [{ index, otherSku }];
    skus.set(key, variant.sku);
    return [];
  });
  if (duplicates.length > 0) throw new VariantDuplicateError(duplicates);
}

const toJson = (value: object | undefined) =>
  value as Prisma.InputJsonObject | undefined;

function toTemplateColumns(
  values: Partial<TemplateValues>,
): Prisma.ring_templatesUncheckedUpdateInput {
  return {
    name: values.name,
    description: values.description,
    gallery_asset_ids: values.galleryAssetIds && [...values.galleryAssetIds],
    glb_asset_id: values.glbAssetId,
    geometry_schema: toJson(values.geometrySchema),
    stone_rules: toJson(values.stoneRules),
  };
}

function toVariantColumns(
  values: Partial<VariantValues>,
): Prisma.ring_variantsUncheckedUpdateInput {
  return {
    standard_weight_g: values.standardWeightG,
    glb_asset_override_id: values.glbAssetId,
    geometry_spec: toJson(values.geometrySpec),
    stone_rules_override:
      values.stoneRulesOverride === null
        ? Prisma.DbNull
        : toJson(values.stoneRulesOverride),
    is_active: values.isActive,
  };
}

function toStoredTemplate(row: ring_templates): StoredTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    galleryAssetIds: row.gallery_asset_ids,
    glbAssetId: row.glb_asset_id,
    geometrySchema: readGeometrySchema(row.geometry_schema),
    stoneRules: readStoneRules(row.stone_rules),
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

function toStoredVariant(row: ring_variants): StoredVariant {
  return {
    id: row.id,
    templateId: row.template_id,
    materialId: row.material_id,
    ringSizeId: row.ring_size_id,
    sku: row.sku,
    standardWeightG: row.standard_weight_g.toNumber(),
    glbAssetId: row.glb_asset_override_id,
    geometrySpec: readGeometrySpec(row.geometry_spec),
    stoneRulesOverride: readStoneRulesOverride(row.stone_rules_override),
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}
