import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  compatibilityRevision,
  galleryRevision,
} from '../application/catalog.mapper';
import {
  GEMSTONE_GROUP_SELECTION_MODE,
  GEMSTONE_LAYOUT_ERRORS,
  gemstoneLayoutRevision,
  isNodeOnlyChange,
  planGemstoneLayout,
  type GemstoneLayoutGroupValue,
  type StoredGemstoneGroup,
} from '../application/gemstone-layout';
import { Prisma } from '../../../../../generated/legacy/client';
import type {
  gemstone_options,
  gemstone_slots,
  materials,
  ring_templates,
  template_compatibilities,
  template_variants,
} from '../../../../../generated/legacy/client';
import { activeAt } from '../../../shared/pricing/infrastructure/active-prices';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  CatalogRepository,
  CreateGemstoneOptionInput,
  CreateMaterialInput,
  CreateTemplateInput,
  CollectionVariantRow,
  CreateVariantInput,
  FindGemstonesFilter,
  GalleryImageRecord,
  FindTemplatesFilter,
  GemstoneOptionRecord,
  GemstoneSlotRecord,
  MaterialRecord,
  PaginatedResult,
  ResizePolicyVariantRecord,
  RingTemplateRecord,
  TemplateCompatibilityRecord,
  TemplateVariantRecord,
  UpdateMaterialInput,
  UpdateTemplateInput,
  UpdateVariantInput,
  AdviceTemplateRow,
  TemplateRefRecord,
  ApplyTemplateGlbInput,
  PendingGlbRecord,
  PendingGlbSlotRecord,
} from '../application/catalog.repository';
import type { EngravingTemplateRow } from '../application/engraving-spec';
import {
  pendingGlbReplaceConflict,
  type GlbIssue,
  type GlbSlot,
} from '../application/template-glb';

function parseGallery(value: unknown): GalleryImageRecord[] {
  if (!Array.isArray(value)) return [];
  const images: GalleryImageRecord[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const e = item as Record<string, unknown>;
    if (
      typeof e.id === 'string' &&
      typeof e.asset_key === 'string' &&
      typeof e.sort_order === 'number' &&
      typeof e.is_primary === 'boolean'
    ) {
      images.push({
        id: e.id,
        assetKey: e.asset_key,
        sortOrder: e.sort_order,
        isPrimary: e.is_primary,
      });
    }
  }
  return images;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const stringOf = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** Reads ring_templates.pending_glb (snake_case JSON); undefined when absent or unreadable. */
function parsePendingGlb(value: unknown): PendingGlbRecord | undefined {
  if (!isRecord(value) || typeof value.revision !== 'string') return undefined;
  const errors: GlbIssue[] = Array.isArray(value.errors)
    ? (value.errors as unknown[]).filter(isRecord).map((e) => ({
        code: stringOf(e.code),
        message: stringOf(e.message),
        field: stringOf(e.field),
      }))
    : [];
  const nodeNames = Array.isArray(value.node_names)
    ? (value.node_names as unknown[]).filter(
        (n): n is string => typeof n === 'string',
      )
    : [];
  const suggestedMapping: PendingGlbSlotRecord[] = Array.isArray(
    value.suggested_mapping,
  )
    ? (value.suggested_mapping as unknown[]).filter(isRecord).map((m) => ({
        slotId: stringOf(m.slot_id),
        slotCode: stringOf(m.slot_code),
        groupCode: stringOf(m.group_code),
        slotIndex: typeof m.slot_index === 'number' ? m.slot_index : 0,
        nodeName: stringOf(m.node_name),
      }))
    : [];
  return {
    revision: value.revision,
    assetKey: stringOf(value.asset_key),
    sizeBytes: typeof value.size_bytes === 'number' ? value.size_bytes : 0,
    isValid: value.is_valid === true,
    errors,
    nodeNames,
    suggestedMapping,
    ...(isRecord(value.engrave_spec)
      ? { engraveSpec: value.engrave_spec }
      : {}),
    uploadedByUserId: stringOf(value.uploaded_by_user_id),
    uploadedAt: stringOf(value.uploaded_at),
  };
}

function toPendingGlbJson(pending: PendingGlbRecord): Prisma.InputJsonObject {
  return {
    revision: pending.revision,
    asset_key: pending.assetKey,
    size_bytes: pending.sizeBytes,
    is_valid: pending.isValid,
    errors: pending.errors.map((e) => ({
      code: e.code,
      message: e.message,
      field: e.field,
    })),
    node_names: [...pending.nodeNames],
    suggested_mapping: pending.suggestedMapping.map((m) => ({
      slot_id: m.slotId,
      slot_code: m.slotCode,
      group_code: m.groupCode,
      slot_index: m.slotIndex,
      node_name: m.nodeName,
    })),
    engrave_spec: (pending.engraveSpec ?? null) as Prisma.InputJsonValue | null,
    uploaded_by_user_id: pending.uploadedByUserId,
    uploaded_at: pending.uploadedAt,
  };
}

function toTemplateRecord(row: ring_templates): RingTemplateRecord {
  const pendingGlb = parsePendingGlb(row.pending_glb);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? undefined,
    glbAssetKey: row.glb_asset_key,
    stoneLayout: row.stone_layout,
    designSupportedPersonalizationPackages:
      row.design_supported_personalization_packages ?? [],
    galleryImages: parseGallery(row.gallery_images),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mappingVersion: row.mapping_version,
    engraveSpecJson: row.engrave_spec_json,
    ...(pendingGlb ? { pendingGlb } : {}),
  };
}

function toMaterialRecord(row: materials): MaterialRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    materialFamily: row.material_family ?? undefined,
    purityPercent: row.purity_percent ? Number(row.purity_percent) : undefined,
    color: row.color ?? undefined,
    status: row.status,
    updatedAt: row.updated_at,
  };
}

function toVariantRecord(row: template_variants): TemplateVariantRecord {
  return {
    id: row.id,
    ringTemplateId: row.ring_template_id,
    materialId: row.material_id,
    standardSize: Number(row.standard_size),
    maxUpDelta: row.max_up_delta ? Number(row.max_up_delta) : undefined,
    maxDownDelta: row.max_down_delta ? Number(row.max_down_delta) : undefined,
    resizeMethod: row.resize_method ?? undefined,
    addedMetalAllowed: row.added_metal_allowed,
    localWallThicknessMm: Number(row.local_wall_thickness_mm),
    minRemainingWallThicknessMm: Number(row.min_remaining_wall_thickness_mm),
    maxSafeEngravingDepthMm: Number(row.max_safe_engraving_depth_mm),
    status: row.status,
    collectionCodes: row.collection_codes,
    updatedAt: row.updated_at,
  };
}

function toGemstoneOptionRecord(row: gemstone_options): GemstoneOptionRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    stoneType: row.stone_type,
    shape: row.shape,
    lengthMm: Number(row.length_mm),
    widthMm: Number(row.width_mm),
    colorGrade: row.color_grade ?? undefined,
    clarityGrade: row.clarity_grade ?? undefined,
    certifiedRequired: row.certified_required,
    status: row.status,
  };
}

function toGemstoneSlotRecord(
  row: gemstone_slots & { gemstone_groups?: { is_required: boolean } | null },
): GemstoneSlotRecord {
  return {
    id: row.id,
    slotIndex: row.slot_index,
    gemstoneGroupId: row.gemstone_group_id,
    glbNodeName: row.glb_node_name,
    isRequired: row.gemstone_groups?.is_required ?? false,
  };
}

function toCompatibilityRecord(
  row: template_compatibilities,
): TemplateCompatibilityRecord {
  return {
    templateVariantId: row.template_variant_id,
    gemstoneGroupId: row.gemstone_group_id,
    gemstoneOptionId: row.gemstone_option_id,
  };
}

@Injectable()
export class PrismaCatalogRepository implements CatalogRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findManyTemplates(
    filter: FindTemplatesFilter,
  ): Promise<PaginatedResult<RingTemplateRecord>> {
    const where: Prisma.ring_templatesWhereInput = {
      status: filter.status ?? (filter.includeInactive ? undefined : 'ACTIVE'),
    };

    if (filter.search && filter.search.trim() !== '') {
      where.OR = [
        { name: { contains: filter.search.trim(), mode: 'insensitive' } },
        { code: { contains: filter.search.trim(), mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.ring_templates.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: { code: 'asc' },
      }),
      this.prisma.ring_templates.count({ where }),
    ]);

    return { rows: rows.map((r) => toTemplateRecord(r)), total };
  }

  async findTemplateById(id: string): Promise<RingTemplateRecord | undefined> {
    const row = await this.prisma.ring_templates.findUnique({ where: { id } });
    return row ? toTemplateRecord(row) : undefined;
  }

  async findTemplateByCode(
    code: string,
  ): Promise<RingTemplateRecord | undefined> {
    const row = await this.prisma.ring_templates.findUnique({
      where: { code },
    });
    return row ? toTemplateRecord(row) : undefined;
  }

  async createTemplate(data: CreateTemplateInput): Promise<RingTemplateRecord> {
    const row = await this.prisma.ring_templates.create({
      data: {
        code: data.code,
        name: data.name,
        description: data.description,
        glb_asset_key: data.glbAssetKey,
        stone_layout: data.stoneLayout,
        design_supported_personalization_packages:
          data.designSupportedPersonalizationPackages,
        status: data.status,
        created_by_user_id: data.createdByUserId,
      },
    });
    return toTemplateRecord(row);
  }

  async updateTemplate(
    id: string,
    data: UpdateTemplateInput,
  ): Promise<RingTemplateRecord> {
    const updateData: Prisma.ring_templatesUpdateInput = {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined
        ? { description: data.description }
        : {}),
      ...(data.stoneLayout !== undefined
        ? { stone_layout: data.stoneLayout }
        : {}),
      ...(data.designSupportedPersonalizationPackages !== undefined
        ? {
            design_supported_personalization_packages:
              data.designSupportedPersonalizationPackages,
          }
        : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      // No DB trigger maintains updated_at; expectedTemplateUpdatedAt relies on it.
      updated_at: new Date(),
    };

    if (data.expectedUpdatedAt) {
      const expected = data.expectedUpdatedAt;
      const row = await this.prisma.$transaction(async (tx) => {
        await this.assertTemplateWritable(tx, id, expected, false);
        return tx.ring_templates.update({ where: { id }, data: updateData });
      });
      return toTemplateRecord(row);
    }

    const row = await this.prisma.ring_templates.update({
      where: { id },
      data: updateData,
    });
    return toTemplateRecord(row);
  }

  async replaceTemplateGallery(
    id: string,
    images: readonly GalleryImageRecord[],
    expectedRevision?: string,
  ): Promise<RingTemplateRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM catalog.ring_templates WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.ring_templates.findUnique({
        where: { id },
        select: { status: true, gallery_images: true },
      });
      if (!current) throw new NotFoundException(`Template '${id}' not found`);
      if (current.status === 'ARCHIVED') {
        throw new ConflictException('TEMPLATE_ARCHIVED');
      }
      const storedRevision = galleryRevision(
        parseGallery(current.gallery_images),
      );
      if (expectedRevision && expectedRevision !== storedRevision) {
        throw new ConflictException(`GALLERY_CHANGED:${storedRevision}`);
      }
      return tx.ring_templates.update({
        where: { id },
        data: {
          gallery_images: images.map((image) => ({
            id: image.id,
            asset_key: image.assetKey,
            sort_order: image.sortOrder,
            is_primary: image.isPrimary,
          })),
          updated_at: new Date(),
        },
      });
    });
    return toTemplateRecord(row);
  }

  async findTemplateGlbSlots(templateId: string): Promise<GlbSlot[]> {
    const rows = await this.prisma.gemstone_slots.findMany({
      where: { gemstone_groups: { ring_template_id: templateId } },
      include: {
        gemstone_groups: { select: { code: true, sequence_no: true } },
      },
      orderBy: [
        { gemstone_groups: { sequence_no: 'asc' } },
        { gemstone_groups: { code: 'asc' } },
        { slot_index: 'asc' },
      ],
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      slotIndex: row.slot_index,
      groupCode: row.gemstone_groups.code,
      glbNodeName: row.glb_node_name,
    }));
  }

  async savePendingGlb(
    id: string,
    pending: PendingGlbRecord,
    expectedPendingRevision?: string,
  ): Promise<RingTemplateRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertTemplateWritable(tx, id, undefined, true);
      await this.assertReplacesPendingGlb(tx, id, expectedPendingRevision);
      return tx.ring_templates.update({
        where: { id },
        data: { pending_glb: toPendingGlbJson(pending) },
      });
    });
    return toTemplateRecord(row);
  }

  async applyTemplateGlb(
    id: string,
    input: ApplyTemplateGlbInput,
  ): Promise<RingTemplateRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertTemplateWritable(tx, id, undefined, true);
      if (input.pendingRevision !== undefined) {
        const current = await tx.ring_templates.findUnique({
          where: { id },
          select: { pending_glb: true },
        });
        const stored = parsePendingGlb(current?.pending_glb);
        if (stored?.revision !== input.pendingRevision) {
          throw new ConflictException(
            `GLB_PENDING_CHANGED:${stored?.revision ?? 'NONE'}`,
          );
        }
      }
      if (input.replacesPending) {
        await this.assertReplacesPendingGlb(
          tx,
          id,
          input.replacesPending.expectedRevision,
        );
      }
      const slotCount = await tx.gemstone_slots.count({
        where: { gemstone_groups: { ring_template_id: id } },
      });
      if (slotCount !== input.slotNodes.length) {
        throw new ConflictException('GLB_SLOTS_CHANGED');
      }
      const now = new Date();
      for (const pair of input.slotNodes) {
        const updated = await tx.gemstone_slots.updateMany({
          where: {
            id: pair.slotId,
            gemstone_groups: { ring_template_id: id },
          },
          data: { glb_node_name: pair.nodeName, updated_at: now },
        });
        if (updated.count !== 1) {
          throw new ConflictException('GLB_SLOTS_CHANGED');
        }
      }
      const spec = input.engraveSpec;
      const surface =
        spec && isRecord(spec.engrave_surface) ? spec.engrave_surface : {};
      return tx.ring_templates.update({
        where: { id },
        data: {
          glb_asset_key: input.assetKey,
          mapping_version: { increment: 1 },
          pending_glb: Prisma.DbNull,
          ...(spec
            ? {
                engrave_spec_json: spec as Prisma.InputJsonObject,
                // Same derivation as the seed.
                boundary_json:
                  ((surface.boundary ?? surface.boundary_uv) as
                    Prisma.InputJsonValue | undefined) ?? Prisma.DbNull,
                forbidden_zones_json: surface.forbidden_zones ?? [],
              }
            : {}),
          updated_at: now,
        },
      });
    });
    return toTemplateRecord(row);
  }

  countSellableVariantsForTemplate(
    templateId: string,
    at: Date,
  ): Promise<number> {
    return countSellableVariants(this.prisma, templateId, at);
  }

  async findSellableCollectionVariants(
    code?: string,
  ): Promise<CollectionVariantRow[]> {
    const rows = await this.prisma.template_variants.findMany({
      where: {
        status: 'ACTIVE',
        ring_templates: { status: 'ACTIVE' },
        materials: { status: 'ACTIVE' },
        collection_codes: code ? { has: code } : { isEmpty: false },
      },
      select: {
        id: true,
        collection_codes: true,
        ring_templates: { select: { id: true, code: true, name: true } },
      },
      orderBy: [
        { ring_templates: { name: 'asc' } },
        { standard_size: 'asc' },
        { id: 'asc' },
      ],
    });
    return rows.map((r) => ({
      variantId: r.id,
      collectionCodes: r.collection_codes,
      templateId: r.ring_templates.id,
      templateCode: r.ring_templates.code,
      templateName: r.ring_templates.name,
    }));
  }

  async findManyMaterials(status = 'ACTIVE'): Promise<MaterialRecord[]> {
    const rows = await this.prisma.materials.findMany({
      where: status ? { status } : undefined,
      orderBy: { code: 'asc' },
    });
    return rows.map((r) => toMaterialRecord(r));
  }

  async findMaterialById(id: string): Promise<MaterialRecord | undefined> {
    const row = await this.prisma.materials.findUnique({ where: { id } });
    return row ? toMaterialRecord(row) : undefined;
  }

  async findMaterialByCode(code: string): Promise<MaterialRecord | undefined> {
    const row = await this.prisma.materials.findUnique({ where: { code } });
    return row ? toMaterialRecord(row) : undefined;
  }

  async createMaterial(data: CreateMaterialInput): Promise<MaterialRecord> {
    const row = await this.prisma.materials.create({
      data: {
        code: data.code,
        name: data.name,
        material_family: data.materialFamily,
        purity_percent:
          data.purityPercent !== undefined
            ? new Prisma.Decimal(data.purityPercent)
            : undefined,
        color: data.color,
        status: data.status,
      },
    });
    return toMaterialRecord(row);
  }

  async updateMaterial(
    id: string,
    data: UpdateMaterialInput,
  ): Promise<MaterialRecord> {
    const updateData: Prisma.materialsUpdateInput = {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.materialFamily !== undefined
        ? { material_family: data.materialFamily }
        : {}),
      ...(data.purityPercent !== undefined
        ? { purity_percent: new Prisma.Decimal(data.purityPercent) }
        : {}),
      ...(data.color !== undefined ? { color: data.color } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    };

    const row = await this.prisma.$transaction(async (tx) => {
      if (data.expectedUpdatedAt) {
        // Lock the material so the check and the write cannot interleave with another editor.
        await tx.$queryRaw`SELECT id FROM catalog.materials WHERE id = ${id}::uuid FOR UPDATE`;
        const current = await tx.materials.findUnique({
          where: { id },
          select: { updated_at: true },
        });
        if (!current) throw new NotFoundException(`Material '${id}' not found`);
        if (current.updated_at.getTime() !== data.expectedUpdatedAt.getTime()) {
          throw new ConflictException(
            `MATERIAL_CHANGED:${current.updated_at.toISOString()}`,
          );
        }
      }
      return tx.materials.update({
        where: { id },
        data: { ...updateData, updated_at: new Date() },
      });
    });
    return toMaterialRecord(row);
  }

  async findVariantsByTemplateId(
    templateId: string,
    materialId?: string,
    status = 'ACTIVE',
  ): Promise<TemplateVariantRecord[]> {
    const rows = await this.prisma.template_variants.findMany({
      where: {
        ring_template_id: templateId,
        ...(materialId ? { material_id: materialId } : {}),
        ring_templates: { status: 'ACTIVE' },
        materials: { status: 'ACTIVE' },
        status,
      },
      orderBy: { standard_size: 'asc' },
    });
    return rows.map((r) => toVariantRecord(r));
  }

  async findAllVariantsByTemplateId(
    templateId: string,
  ): Promise<TemplateVariantRecord[]> {
    const rows = await this.prisma.template_variants.findMany({
      where: { ring_template_id: templateId },
      orderBy: [{ standard_size: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => toVariantRecord(r));
  }

  async findVariantByTemplateMaterialAndSize(
    templateId: string,
    materialId: string,
    standardSize: number,
  ): Promise<TemplateVariantRecord | undefined> {
    const row = await this.prisma.template_variants.findFirst({
      where: {
        ring_template_id: templateId,
        material_id: materialId,
        standard_size: standardSize,
        ring_templates: { status: 'ACTIVE' },
        materials: { status: 'ACTIVE' },
        status: 'ACTIVE',
      },
    });
    return row ? toVariantRecord(row) : undefined;
  }

  async findTemplateVariantById(
    id: string,
  ): Promise<TemplateVariantRecord | undefined> {
    const row = await this.prisma.template_variants.findUnique({
      where: { id },
    });
    return row ? toVariantRecord(row) : undefined;
  }

  async createVariant(
    data: CreateVariantInput,
  ): Promise<TemplateVariantRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      // Lock the parent template so a concurrent archive/edit cannot slip between check and insert.
      await this.assertTemplateWritable(
        tx,
        data.ringTemplateId,
        data.expectedTemplateUpdatedAt,
        true,
      );
      // Q4: under the template lock, so two creates of the same row cannot both pass.
      const duplicate = await tx.template_variants.findFirst({
        where: {
          ring_template_id: data.ringTemplateId,
          material_id: data.materialId,
          standard_size: new Prisma.Decimal(data.standardSize),
        },
        select: { id: true, status: true },
      });
      if (duplicate) {
        throw new ConflictException(
          `VARIANT_EXISTS:${duplicate.id}:${duplicate.status}`,
        );
      }
      return tx.template_variants.create({
        data: {
          ring_templates: { connect: { id: data.ringTemplateId } },
          materials: { connect: { id: data.materialId } },
          standard_size: new Prisma.Decimal(data.standardSize),
          max_up_delta:
            data.maxUpDelta !== undefined
              ? new Prisma.Decimal(data.maxUpDelta)
              : undefined,
          max_down_delta:
            data.maxDownDelta !== undefined
              ? new Prisma.Decimal(data.maxDownDelta)
              : undefined,
          resize_method: data.resizeMethod,
          added_metal_allowed: data.addedMetalAllowed,
          local_wall_thickness_mm: new Prisma.Decimal(
            data.localWallThicknessMm,
          ),
          min_remaining_wall_thickness_mm: new Prisma.Decimal(
            data.minRemainingWallThicknessMm,
          ),
          max_safe_engraving_depth_mm: new Prisma.Decimal(
            data.maxSafeEngravingDepthMm,
          ),
          status: data.status,
          created_by_user_id: data.createdByUserId,
        },
      });
    });
    return toVariantRecord(row);
  }

  async updateVariant(
    id: string,
    data: UpdateVariantInput,
  ): Promise<TemplateVariantRecord> {
    const updateData: Prisma.template_variantsUpdateInput = {
      ...(data.standardSize !== undefined
        ? { standard_size: new Prisma.Decimal(data.standardSize) }
        : {}),
      ...(data.maxUpDelta !== undefined
        ? { max_up_delta: new Prisma.Decimal(data.maxUpDelta) }
        : {}),
      ...(data.maxDownDelta !== undefined
        ? { max_down_delta: new Prisma.Decimal(data.maxDownDelta) }
        : {}),
      ...(data.resizeMethod !== undefined
        ? { resize_method: data.resizeMethod }
        : {}),
      ...(data.addedMetalAllowed !== undefined
        ? { added_metal_allowed: data.addedMetalAllowed }
        : {}),
      ...(data.localWallThicknessMm !== undefined
        ? {
            local_wall_thickness_mm: new Prisma.Decimal(
              data.localWallThicknessMm,
            ),
          }
        : {}),
      ...(data.minRemainingWallThicknessMm !== undefined
        ? {
            min_remaining_wall_thickness_mm: new Prisma.Decimal(
              data.minRemainingWallThicknessMm,
            ),
          }
        : {}),
      ...(data.maxSafeEngravingDepthMm !== undefined
        ? {
            max_safe_engraving_depth_mm: new Prisma.Decimal(
              data.maxSafeEngravingDepthMm,
            ),
          }
        : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.collectionCodes !== undefined
        ? { collection_codes: { set: data.collectionCodes } }
        : {}),
    };

    const row = await this.prisma.$transaction(async (tx) => {
      // CAT-VARIANT-STATUS (R1-R5): checked under the template row lock, so two editors
      // cannot stop the last two sellable variants at the same time.
      let stopsSellableVariantOf: string | undefined;
      if (data.status !== undefined) {
        const variant = await tx.template_variants.findUnique({
          where: { id },
          select: {
            status: true,
            ring_template_id: true,
            materials: { select: { status: true } },
          },
        });
        if (!variant) throw new NotFoundException(`Variant '${id}' not found`);
        await tx.$queryRaw`SELECT id FROM catalog.ring_templates WHERE id = ${variant.ring_template_id}::uuid FOR UPDATE`;
        const template = await tx.ring_templates.findUniqueOrThrow({
          where: { id: variant.ring_template_id },
          select: { status: true },
        });
        // R5: resending the stored status alone is a no-op that keeps updated_at.
        const onlyStatus = Object.keys(updateData).length === 1;
        if (onlyStatus && variant.status === data.status) {
          return tx.template_variants.findUniqueOrThrow({ where: { id } });
        }
        if (template.status === 'ARCHIVED') {
          throw new ConflictException('TEMPLATE_ARCHIVED'); // R1
        }
        if (
          data.status === 'ACTIVE' &&
          variant.status !== 'ACTIVE' &&
          variant.materials.status !== 'ACTIVE'
        ) {
          throw new ConflictException('MATERIAL_INACTIVE'); // R3
        }
        if (
          data.status !== 'ACTIVE' &&
          variant.status === 'ACTIVE' &&
          template.status === 'ACTIVE'
        ) {
          stopsSellableVariantOf = variant.ring_template_id; // R2, checked after the write
        }
      }
      if (data.expectedTemplateUpdatedAt) {
        const owner = await tx.template_variants.findUnique({
          where: { id },
          select: { ring_template_id: true },
        });
        if (!owner) throw new NotFoundException(`Variant '${id}' not found`);
        await this.assertTemplateWritable(
          tx,
          owner.ring_template_id,
          data.expectedTemplateUpdatedAt,
          false,
        );
      }
      if (data.expectedUpdatedAt) {
        // Lock the variant so the check and the write cannot interleave with another editor.
        await tx.$queryRaw`SELECT id FROM catalog.template_variants WHERE id = ${id}::uuid FOR UPDATE`;
        const current = await tx.template_variants.findUnique({
          where: { id },
          select: { updated_at: true },
        });
        if (!current) throw new NotFoundException(`Variant '${id}' not found`);
        if (current.updated_at.getTime() !== data.expectedUpdatedAt.getTime()) {
          throw new ConflictException(
            `VARIANT_CHANGED:${current.updated_at.toISOString()}`,
          );
        }
      }
      const updated = await tx.template_variants.update({
        where: { id },
        data: { ...updateData, updated_at: new Date() },
      });
      if (
        stopsSellableVariantOf &&
        (await countSellableVariants(
          tx,
          stopsSellableVariantOf,
          new Date(),
        )) === 0
      ) {
        // An ACTIVE template must keep one sellable variant (same rule as publish).
        throw new ConflictException('VARIANT_LAST_ACTIVE');
      }
      return updated;
    });
    return toVariantRecord(row);
  }

  async findManyGemstoneOptions(
    filter: FindGemstonesFilter,
  ): Promise<PaginatedResult<GemstoneOptionRecord>> {
    const where: Prisma.gemstone_optionsWhereInput = {
      status: filter.status ?? 'ACTIVE',
      ...(filter.stoneType ? { stone_type: filter.stoneType } : {}),
      ...(filter.shape ? { shape: filter.shape } : {}),
      ...(filter.isCertified !== undefined
        ? { certified_required: filter.isCertified }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.gemstone_options.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: { code: 'asc' },
      }),
      this.prisma.gemstone_options.count({ where }),
    ]);

    return { rows: rows.map((r) => toGemstoneOptionRecord(r)), total };
  }

  async findGemstoneOptionByCode(
    code: string,
  ): Promise<GemstoneOptionRecord | undefined> {
    const row = await this.prisma.gemstone_options.findUnique({
      where: { code },
    });
    return row ? toGemstoneOptionRecord(row) : undefined;
  }

  async createGemstoneOption(
    data: CreateGemstoneOptionInput,
  ): Promise<GemstoneOptionRecord> {
    const row = await this.prisma.gemstone_options.create({
      data: {
        code: data.code,
        name: data.name,
        stone_type: data.stoneType,
        shape: data.shape,
        length_mm: new Prisma.Decimal(data.lengthMm),
        width_mm: new Prisma.Decimal(data.widthMm),
        color_grade: data.colorGrade,
        clarity_grade: data.clarityGrade,
        certified_required: data.certifiedRequired,
        status: data.status,
      },
    });
    return toGemstoneOptionRecord(row);
  }

  async findGemstoneSlotsByTemplateId(
    templateId: string,
  ): Promise<GemstoneSlotRecord[]> {
    const rows = await this.prisma.gemstone_slots.findMany({
      where: {
        gemstone_groups: {
          ring_template_id: templateId,
          ring_templates: { status: 'ACTIVE' },
        },
      },
      include: {
        gemstone_groups: {
          select: {
            is_required: true,
          },
        },
      },
      orderBy: { slot_index: 'asc' },
    });
    return rows.map((r) => toGemstoneSlotRecord(r));
  }

  async findCompatibilities(
    variantId: string,
    gemstoneOptionIds: string[],
  ): Promise<TemplateCompatibilityRecord[]> {
    if (gemstoneOptionIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.template_compatibilities.findMany({
      where: {
        template_variant_id: variantId,
        gemstone_option_id: { in: gemstoneOptionIds },
        gemstone_options: { status: 'ACTIVE' },
      },
    });
    return rows.map((r) => toCompatibilityRecord(r));
  }

  async findConfigurationCompatibilities(variantIds: readonly string[]) {
    const rows = await this.prisma.template_compatibilities.findMany({
      where: {
        template_variant_id: { in: [...variantIds] },
        gemstone_options: { status: 'ACTIVE' },
      },
      include: { gemstone_options: true },
      orderBy: { gemstone_option_id: 'asc' },
    });
    return rows.map((row) => ({
      ...toCompatibilityRecord(row),
      option: toGemstoneOptionRecord(row.gemstone_options),
    }));
  }

  /**
   * Locks the parent template row and verifies it is writable: not ARCHIVED when
   * rejectArchived, and (when given) still at the updated_at the editor saw.
   */
  /** Upload rule of FE review 10/12 item 09, read under the template row lock. */
  private async assertReplacesPendingGlb(
    tx: Prisma.TransactionClient,
    id: string,
    expectedRevision: string | undefined,
  ): Promise<void> {
    const current = await tx.ring_templates.findUnique({
      where: { id },
      select: { pending_glb: true },
    });
    const conflict = pendingGlbReplaceConflict(
      parsePendingGlb(current?.pending_glb)?.revision,
      expectedRevision,
    );
    if (conflict) throw new ConflictException(conflict);
  }

  private async assertTemplateWritable(
    tx: Prisma.TransactionClient,
    templateId: string,
    expectedUpdatedAt: Date | undefined,
    rejectArchived: boolean,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM catalog.ring_templates WHERE id = ${templateId}::uuid FOR UPDATE`;
    const template = await tx.ring_templates.findUnique({
      where: { id: templateId },
      select: { status: true, updated_at: true },
    });
    if (!template) {
      throw new NotFoundException(`Template '${templateId}' not found`);
    }
    if (rejectArchived && template.status === 'ARCHIVED') {
      throw new ConflictException('TEMPLATE_ARCHIVED');
    }
    if (
      expectedUpdatedAt &&
      template.updated_at.getTime() !== expectedUpdatedAt.getTime()
    ) {
      throw new ConflictException(
        `TEMPLATE_CHANGED:${template.updated_at.toISOString()}`,
      );
    }
  }

  async findCompatibilityRows(
    variantIds: readonly string[],
  ): Promise<TemplateCompatibilityRecord[]> {
    if (variantIds.length === 0) return [];
    const rows = await this.prisma.template_compatibilities.findMany({
      where: { template_variant_id: { in: [...variantIds] } },
      select: {
        template_variant_id: true,
        gemstone_group_id: true,
        gemstone_option_id: true,
      },
    });
    return rows.map((r) => ({
      templateVariantId: r.template_variant_id,
      gemstoneGroupId: r.gemstone_group_id,
      gemstoneOptionId: r.gemstone_option_id,
    }));
  }

  async findGemstoneGroup(
    gemstoneGroupId: string,
  ): Promise<{ code: string; isRequired: boolean } | undefined> {
    const row = await this.prisma.gemstone_groups.findUnique({
      where: { id: gemstoneGroupId },
      select: { code: true, is_required: true },
    });
    return row ? { code: row.code, isRequired: row.is_required } : undefined;
  }

  countActiveGemstoneOptions(optionIds: readonly string[]): Promise<number> {
    if (optionIds.length === 0) return Promise.resolve(0);
    return this.prisma.gemstone_options.count({
      where: { id: { in: [...optionIds] }, status: 'ACTIVE' },
    });
  }

  async findGemstoneGroupTemplateId(
    gemstoneGroupId: string,
  ): Promise<string | undefined> {
    const row = await this.prisma.gemstone_groups.findUnique({
      where: { id: gemstoneGroupId },
      select: { ring_template_id: true },
    });
    return row?.ring_template_id;
  }

  async findRequiredGroupsWithoutStones(templateId: string): Promise<string[]> {
    const [groups, variants] = await Promise.all([
      this.prisma.gemstone_groups.findMany({
        where: { ring_template_id: templateId, is_required: true },
        select: { id: true, code: true },
        orderBy: [{ sequence_no: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.template_variants.findMany({
        where: { ring_template_id: templateId, status: 'ACTIVE' },
        select: { id: true },
      }),
    ]);
    if (groups.length === 0 || variants.length === 0) return [];
    const allowed = await this.prisma.template_compatibilities.findMany({
      where: {
        gemstone_group_id: { in: groups.map(({ id }) => id) },
        template_variant_id: { in: variants.map(({ id }) => id) },
        // Only options the customer can actually pick (configuration-options shows ACTIVE ones).
        gemstone_options: { status: 'ACTIVE' },
      },
      select: { gemstone_group_id: true, template_variant_id: true },
    });
    const covered = new Set(
      allowed.map((r) => `${r.gemstone_group_id}:${r.template_variant_id}`),
    );
    return groups
      .filter((group) =>
        variants.some(({ id }) => !covered.has(`${group.id}:${id}`)),
      )
      .map(({ code }) => code);
  }

  findGemstoneLayout(templateId: string): Promise<StoredGemstoneGroup[]> {
    return readGemstoneLayout(this.prisma, templateId);
  }

  replaceGemstoneLayout(
    templateId: string,
    expectedRevision: string,
    groups: readonly GemstoneLayoutGroupValue[],
  ): Promise<StoredGemstoneGroup[]> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertTemplateWritable(tx, templateId, undefined, true);
      const template = await tx.ring_templates.findUniqueOrThrow({
        where: { id: templateId },
        select: { status: true },
      });
      const stored = await readGemstoneLayout(tx, templateId);
      const storedRevision = gemstoneLayoutRevision(stored);
      if (storedRevision !== expectedRevision) {
        throw new ConflictException(
          `${GEMSTONE_LAYOUT_ERRORS.changed}:${storedRevision}`,
        );
      }
      if (template.status !== 'DRAFT' && !isNodeOnlyChange(stored, groups)) {
        throw new ConflictException(GEMSTONE_LAYOUT_ERRORS.locked);
      }

      const plan = planGemstoneLayout(stored, groups);
      const now = new Date();
      try {
        // D4: a removed group takes its compatibilities and slots with it.
        if (plan.deleteGroupIds.length > 0) {
          await tx.template_compatibilities.deleteMany({
            where: { gemstone_group_id: { in: [...plan.deleteGroupIds] } },
          });
          await tx.gemstone_slots.deleteMany({
            where: { gemstone_group_id: { in: [...plan.deleteGroupIds] } },
          });
          await tx.gemstone_groups.deleteMany({
            where: { id: { in: [...plan.deleteGroupIds] } },
          });
        }
        if (plan.deleteSlotIds.length > 0) {
          await tx.gemstone_slots.deleteMany({
            where: { id: { in: [...plan.deleteSlotIds] } },
          });
        }
      } catch (error: unknown) {
        // ring_item_version_gemstones references the slot: an order uses it.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2003'
        ) {
          throw new ConflictException(GEMSTONE_LAYOUT_ERRORS.slotInUse);
        }
        throw error;
      }

      for (const { id, value } of plan.updateGroups) {
        await tx.gemstone_groups.update({
          where: { id },
          data: {
            name: value.name ?? null,
            is_required: value.isRequired,
            sequence_no: value.sequenceNo,
            updated_at: now,
          },
        });
      }
      // Two passes so slot codes can be swapped without hitting (group, code) uniqueness.
      for (const { id } of plan.updateSlots) {
        await tx.gemstone_slots.update({
          where: { id },
          data: { code: `~${id}` },
        });
      }
      for (const { id, value } of plan.updateSlots) {
        await tx.gemstone_slots.update({
          where: { id },
          data: {
            code: value.code,
            glb_node_name: value.glbNodeName,
            updated_at: now,
          },
        });
      }
      if (plan.createSlots.length > 0) {
        await tx.gemstone_slots.createMany({
          data: plan.createSlots.map(({ groupId, value }) => ({
            gemstone_group_id: groupId,
            code: value.code,
            slot_index: value.slotIndex,
            glb_node_name: value.glbNodeName,
          })),
        });
      }
      for (const group of plan.createGroups) {
        await tx.gemstone_groups.create({
          data: {
            ring_template_id: templateId,
            code: group.code,
            name: group.name ?? null,
            selection_mode: GEMSTONE_GROUP_SELECTION_MODE,
            is_required: group.isRequired,
            sequence_no: group.sequenceNo,
            gemstone_slots: {
              create: group.slots.map((slot) => ({
                code: slot.code,
                slot_index: slot.slotIndex,
                glb_node_name: slot.glbNodeName,
              })),
            },
          },
        });
      }
      return readGemstoneLayout(tx, templateId);
    });
  }

  async findCompatibilityRevisions(
    variantIds: readonly string[],
  ): Promise<Map<string, string>> {
    const rows = await this.prisma.template_compatibilities.findMany({
      where: { template_variant_id: { in: [...variantIds] } },
      select: {
        template_variant_id: true,
        gemstone_group_id: true,
        gemstone_option_id: true,
      },
    });
    const sets = new Map<string, string[]>();
    for (const r of rows) {
      const key = `${r.template_variant_id}:${r.gemstone_group_id}`;
      const ids = sets.get(key) ?? [];
      ids.push(r.gemstone_option_id);
      sets.set(key, ids);
    }
    return new Map(
      [...sets].map(([key, ids]) => [key, compatibilityRevision(ids)]),
    );
  }

  async updateCompatibilities(
    templateVariantId: string,
    gemstoneGroupId: string,
    gemstoneOptionIds: string[],
    expectedRevision?: string,
  ): Promise<{ gemstoneOptionIds: string[]; revision: string }> {
    return this.prisma.$transaction(async (tx) => {
      if (expectedRevision) {
        // Serialise editors of the same (variant, group) before comparing.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`${templateVariantId}:${gemstoneGroupId}`}, 0))`;
        const current = await tx.template_compatibilities.findMany({
          where: {
            template_variant_id: templateVariantId,
            gemstone_group_id: gemstoneGroupId,
          },
          select: { gemstone_option_id: true },
        });
        const currentRevision = compatibilityRevision(
          current.map((r) => r.gemstone_option_id),
        );
        if (currentRevision !== expectedRevision) {
          throw new ConflictException(
            `COMPATIBILITY_CHANGED:${currentRevision}`,
          );
        }
      }
      await tx.template_compatibilities.deleteMany({
        where: {
          template_variant_id: templateVariantId,
          gemstone_group_id: gemstoneGroupId,
        },
      });

      if (gemstoneOptionIds.length > 0) {
        await tx.template_compatibilities.createMany({
          data: gemstoneOptionIds.map((optId) => ({
            template_variant_id: templateVariantId,
            gemstone_group_id: gemstoneGroupId,
            gemstone_option_id: optId,
          })),
        });
      }

      return {
        gemstoneOptionIds,
        revision: compatibilityRevision(gemstoneOptionIds),
      };
    });
  }

  async findResizePolicies(filter: {
    templateVariantId?: string;
    templateId?: string;
  }): Promise<ResizePolicyVariantRecord[]> {
    const rows = await this.prisma.template_variants.findMany({
      where: {
        ...(filter.templateVariantId ? { id: filter.templateVariantId } : {}),
        ...(filter.templateId ? { ring_template_id: filter.templateId } : {}),
      },
      include: {
        ring_templates: { select: { id: true, name: true, code: true } },
        materials: { select: { id: true, name: true } },
      },
      orderBy: { standard_size: 'asc' },
    });

    return rows.map((r) => ({
      ...toVariantRecord(r),
      templateName: r.ring_templates.name,
      materialName: r.materials.name,
    }));
  }

  async findTemplateForEngraving(input: {
    ringTemplateId?: string;
    templateVariantId?: string;
  }): Promise<EngravingTemplateRow | undefined> {
    const row =
      input.ringTemplateId !== undefined
        ? await this.prisma.ring_templates.findUnique({
            where: { id: input.ringTemplateId },
          })
        : await this.prisma.ring_templates.findFirst({
            where: {
              template_variants: { some: { id: input.templateVariantId } },
            },
          });
    return row ?? undefined;
  }

  findTemplateRefs(): Promise<TemplateRefRecord[]> {
    return this.prisma.ring_templates.findMany({
      select: { id: true, code: true, name: true, status: true },
      orderBy: { code: 'asc' },
    });
  }

  findAdviceCandidates(): Promise<AdviceTemplateRow[]> {
    return this.prisma.ring_templates.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { code: 'asc' },
      include: {
        gemstone_groups: { select: { id: true, is_required: true } },
        template_variants: {
          where: { status: 'ACTIVE', materials: { status: 'ACTIVE' } },
          include: {
            materials: true,
            template_compatibilities: {
              where: { gemstone_options: { status: 'ACTIVE' } },
              include: { gemstone_options: true },
            },
          },
        },
      },
    });
  }
}

type LayoutReader = Pick<Prisma.TransactionClient, 'gemstone_groups'>;

async function readGemstoneLayout(
  db: LayoutReader,
  templateId: string,
): Promise<StoredGemstoneGroup[]> {
  const rows = await db.gemstone_groups.findMany({
    where: { ring_template_id: templateId },
    include: { gemstone_slots: { orderBy: { slot_index: 'asc' } } },
    orderBy: [{ sequence_no: 'asc' }, { code: 'asc' }],
  });
  return rows.map((group) => ({
    id: group.id,
    code: group.code,
    ...(group.name ? { name: group.name } : {}),
    isRequired: group.is_required,
    sequenceNo: group.sequence_no,
    slots: group.gemstone_slots.map((slot) => ({
      id: slot.id,
      code: slot.code,
      slotIndex: slot.slot_index,
      glbNodeName: slot.glb_node_name,
    })),
  }));
}

/** ACTIVE variants with an ACTIVE material and an effective VND ring blank price (publish rule). */
function countSellableVariants(
  db: Pick<Prisma.TransactionClient, 'template_variants'>,
  templateId: string,
  at: Date,
): Promise<number> {
  return db.template_variants.count({
    where: {
      ring_template_id: templateId,
      status: 'ACTIVE',
      materials: { status: 'ACTIVE' },
      price_items: {
        status: 'ACTIVE',
        price_type: 'RING_BLANK',
        price_versions: { ...activeAt(at), currency: 'VND' },
      },
    },
  });
}
