import {
  ConflictException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  CATALOG_LIMITS,
  CATALOG_REASONS,
  type CatalogVariant,
  type CatalogVariantDraft,
  type CatalogVariantsCreateRequest,
  type CatalogVariantUpdateRequest,
} from '@app/contracts';
import {
  invalid,
  parseGeometrySpec,
  parseStoneRulesOverride,
  type GeometrySpec,
  type JsonIssue,
  type StoneRulesOverride,
} from '../../../shared/ring-configuration';
import {
  CatalogKeyExistsError,
  refuse,
} from '../../shared/application/catalog-errors';
import {
  measure,
  optionalUuid,
  parseJson,
  readExpectedUpdatedAt,
  requireChange,
  requireUuid,
  requireValid,
  skuText,
} from '../../shared/application/catalog-input';
import { RingCatalogQueries } from './ring-catalog.queries';
import {
  RING_CATALOG_REPOSITORY,
  TemplateChangedError,
  VariantDuplicateError,
  type NewVariant,
  type RingCatalogRepository,
  type StoredTemplate,
} from './ring-catalog.repository';
import { RingGlbChecks } from './ring-glb-checks';

const REASONS = {
  notFound: CATALOG_REASONS.VARIANT_NOT_FOUND,
  changed: CATALOG_REASONS.VARIANT_CHANGED,
};

/** `catalog.manage` is checked by the Gateway. */
@Injectable()
export class VariantUseCases {
  constructor(
    @Inject(RING_CATALOG_REPOSITORY)
    private readonly rings: RingCatalogRepository,
    private readonly glbs: RingGlbChecks,
    private readonly queries: RingCatalogQueries,
  ) {}

  /** All or nothing. Each problem names its variant: `variants[3].sku`. */
  async create(
    request: CatalogVariantsCreateRequest,
  ): Promise<{ data: CatalogVariant[] }> {
    requireUserActor(parseVerifiedActor(request.actor));
    const templateId = requireUuid(request.templateId, 'templateId');
    const drafts = request.variants ?? [];
    const max = CATALOG_LIMITS.VARIANTS_PER_CALL;
    if (drafts.length === 0 || drafts.length > max) {
      requireValid([invalid('variants', `phải có từ 1 đến ${max} biến thể`)]);
    }
    const template = await this.requireTemplate(templateId);
    const stoneTypes = await this.rings.stoneTypeCodes();
    const issues: JsonIssue[] = [];
    const variants = drafts.map((draft, index) =>
      readDraft(draft, `variants[${index}].`, template, stoneTypes, issues),
    );
    await this.checkChoices(variants, issues);
    requireValid(issues);
    await this.requireFreeSkus(variants);
    await this.glbs.requireMatch(
      variants.map((variant, index) => ({
        ...variant,
        at: `variants[${index}].`,
      })),
      template.glbAssetId,
    );
    let ids: string[];
    try {
      ids = await refuseVariants(
        this.rings.createVariants(template, variants),
        (index) => `variants[${index}].geometrySpec`,
      );
    } catch (error: unknown) {
      if (!(error instanceof CatalogKeyExistsError)) throw error;
      // Somebody took a SKU after the check above: this names it.
      await this.requireFreeSkus(variants);
      throw new ConflictException(CATALOG_REASONS.SKU_EXISTS);
    }
    return { data: await this.queries.variants(ids) };
  }

  /** Template, material, size and SKU never change: another blank is another SKU. */
  async update(request: CatalogVariantUpdateRequest): Promise<CatalogVariant> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { standardWeightG, geometrySpecJson, stoneRulesOverrideJson } =
      request;
    const { isActive } = request;
    requireChange({
      standardWeightG,
      glbAssetId: request.glbAssetId,
      geometrySpecJson,
      stoneRulesOverrideJson,
      isActive,
    });
    const issues: JsonIssue[] = [];
    if (standardWeightG !== undefined) {
      measure(standardWeightG, 'standardWeightG', issues);
    }
    requireValid(issues);
    const id = requireUuid(request.variantId, 'variantId');
    const newGlbId = optionalUuid(request.glbAssetId, 'glbAssetId');
    const expected = readExpectedUpdatedAt(request.expectedUpdatedAt);

    const variant = await this.rings.findVariant(id);
    if (variant === null) {
      throw new NotFoundException(CATALOG_REASONS.VARIANT_NOT_FOUND);
    }
    if (expected && expected.getTime() !== variant.updatedAt.getTime()) {
      throw new ConflictException(CATALOG_REASONS.VARIANT_CHANGED);
    }
    const changesRing =
      request.glbAssetId !== undefined ||
      geometrySpecJson !== undefined ||
      stoneRulesOverrideJson !== undefined;
    // While it was off, its template may have changed without it.
    const isSwitchedOn = isActive === true && !variant.isActive;
    if (!changesRing && !isSwitchedOn) {
      await refuse(
        this.rings.saveVariant({
          variant,
          changes: { standardWeightG, isActive },
          checkedAgainst: undefined,
        }),
        REASONS,
      );
      return (await this.queries.variants([id]))[0];
    }

    const template = await this.requireTemplate(variant.templateId);
    const ring = readRing(
      geometrySpecJson ?? JSON.stringify(variant.geometrySpec),
      stoneRulesOverrideJson ?? JSON.stringify(variant.stoneRulesOverride),
      '',
      template,
      await this.rings.stoneTypeCodes(),
      issues,
    );
    requireValid(issues);
    const glbAssetId =
      request.glbAssetId === undefined
        ? variant.glbAssetId
        : (newGlbId ?? null);
    await this.glbs.requireMatch(
      [{ ...ring, glbAssetId, at: '' }],
      template.glbAssetId,
    );
    await refuse(
      refuseVariants(
        this.rings.saveVariant({
          variant,
          changes: { standardWeightG, isActive, glbAssetId, ...ring },
          checkedAgainst: template,
        }),
        () => 'geometrySpec',
      ),
      REASONS,
    );
    return (await this.queries.variants([id]))[0];
  }

  private async requireTemplate(id: string): Promise<StoredTemplate> {
    const template = await this.rings.findTemplate(id);
    if (template === null) {
      throw new NotFoundException(CATALOG_REASONS.TEMPLATE_NOT_FOUND);
    }
    return template;
  }

  /** A material or size that is switched off is not for new variants (CAT-23). */
  private async checkChoices(
    variants: readonly NewVariant[],
    issues: JsonIssue[],
  ): Promise<void> {
    const active = await this.rings.activeChoices(
      variants.flatMap(({ materialId, ringSizeId }) => [
        materialId,
        ringSizeId,
      ]),
    );
    variants.forEach(({ materialId, ringSizeId }, index) => {
      if (!active.has(materialId)) {
        issues.push({
          code: 'MATERIAL_NOT_AVAILABLE',
          message: `variants[${index}]: chất liệu không có hoặc đang tắt`,
          field: `variants[${index}].materialId`,
        });
      }
      if (!active.has(ringSizeId)) {
        issues.push({
          code: 'RING_SIZE_NOT_AVAILABLE',
          message: `variants[${index}]: size không có hoặc đang tắt`,
          field: `variants[${index}].ringSizeId`,
        });
      }
    });
  }

  private async requireFreeSkus(
    variants: readonly NewVariant[],
  ): Promise<void> {
    const taken = new Set(
      await this.rings.takenSkus(variants.map(({ sku }) => sku)),
    );
    const issues = variants.flatMap(({ sku }, index) => {
      if (taken.has(sku)) {
        return [
          {
            code: CATALOG_REASONS.SKU_EXISTS,
            message: `variants[${index}]: SKU ${sku} đã có`,
            field: `variants[${index}].sku`,
          },
        ];
      }
      taken.add(sku);
      return [];
    });
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.CONFLICT,
        CATALOG_REASONS.SKU_EXISTS,
        issues,
      );
    }
  }
}

function readDraft(
  draft: CatalogVariantDraft,
  at: string,
  template: StoredTemplate,
  stoneTypes: ReadonlySet<string>,
  issues: JsonIssue[],
): NewVariant {
  skuText(draft.sku, `${at}sku`, issues);
  measure(draft.standardWeightG, `${at}standardWeightG`, issues);
  return {
    ...readRing(
      draft.geometrySpecJson,
      draft.stoneRulesOverrideJson ?? 'null',
      at,
      template,
      stoneTypes,
      issues,
    ),
    materialId: requireUuid(draft.materialId, `${at}materialId`),
    ringSizeId: requireUuid(draft.ringSizeId, `${at}ringSizeId`),
    sku: draft.sku,
    standardWeightG: draft.standardWeightG,
    glbAssetId: optionalUuid(draft.glbAssetId, `${at}glbAssetId`) ?? null,
    isActive: draft.isActive ?? true,
  };
}

/** The value is only used when no issue was added. */
function readRing(
  specJson: string,
  overrideJson: string,
  at: string,
  template: StoredTemplate,
  stoneTypes: ReadonlySet<string>,
  issues: JsonIssue[],
): {
  geometrySpec: GeometrySpec;
  stoneRulesOverride: StoneRulesOverride | null;
} {
  const override = parseJson(overrideJson, `${at}stoneRulesOverride`, issues);
  const rules = parseStoneRulesOverride(
    override ?? {},
    template.stoneRules,
    stoneTypes,
    `${at}stoneRulesOverride`,
  );
  issues.push(...(rules.issues ?? []));
  const value = parseJson(specJson, `${at}geometrySpec`, issues);
  const spec =
    value === undefined
      ? undefined
      : parseGeometrySpec(
          value,
          template.geometrySchema,
          rules.value?.merged ?? template.stoneRules,
          `${at}geometrySpec`,
        );
  issues.push(...(spec?.issues ?? []));
  const own = rules.value?.override ?? {};
  return {
    geometrySpec: spec?.value ?? { zones: {} },
    stoneRulesOverride: Object.keys(own).length > 0 ? own : null,
  };
}

async function refuseVariants<T>(
  work: Promise<T>,
  fieldOf: (index: number) => string,
): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    if (error instanceof TemplateChangedError) {
      throw new ConflictException(CATALOG_REASONS.TEMPLATE_CHANGED);
    }
    if (error instanceof VariantDuplicateError) {
      throw new ReasonedException(
        HttpStatus.CONFLICT,
        CATALOG_REASONS.VARIANT_DUPLICATE,
        error.duplicates.map(({ index, otherSku }) => ({
          code: CATALOG_REASONS.VARIANT_DUPLICATE,
          message: `Giống hệt biến thể ${otherSku}: cùng chất liệu, size, kích thước và tệp GLB`,
          field: fieldOf(index),
        })),
      );
    }
    throw error;
  }
}
