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
  type CatalogIssue,
  type CatalogTemplateCreateRequest,
  type CatalogTemplateDetail,
  type CatalogTemplateUpdateRequest,
} from '@app/contracts';
import {
  invalid,
  parseGeometrySchema,
  parseGeometrySpec,
  parseStoneRules,
  parseStoneRulesOverride,
  text,
  type GeometrySchema,
  type JsonIssue,
  type StoneRules,
} from '../../../shared/ring-configuration';
import {
  CATALOG_ASSETS,
  requireUsable,
  type CatalogAssets,
} from '../../shared/application/catalog-assets.port';
import { refuse } from '../../shared/application/catalog-errors';
import {
  codeText,
  nameText,
  parseJson,
  readExpectedUpdatedAt,
  requireChange,
  requireUuid,
  requireValid,
} from '../../shared/application/catalog-input';
import { RingCatalogQueries } from './ring-catalog.queries';
import {
  RING_CATALOG_READER,
  type RingCatalogReader,
} from './ring-catalog.reader.port';
import {
  RING_CATALOG_REPOSITORY,
  type RingCatalogRepository,
  type StoredTemplate,
  type StoredVariant,
} from './ring-catalog.repository';
import { RingGlbChecks } from './ring-glb-checks';
import { templateFileIssues, templateFileUses } from './template-files';

const descriptionText = text(/^/, CATALOG_LIMITS.DESCRIPTION_LENGTH);

const REASONS = {
  exists: CATALOG_REASONS.TEMPLATE_CODE_EXISTS,
  notFound: CATALOG_REASONS.TEMPLATE_NOT_FOUND,
  changed: CATALOG_REASONS.TEMPLATE_CHANGED,
};

/** `catalog.manage` is checked by the Gateway. */
@Injectable()
export class TemplateUseCases {
  constructor(
    @Inject(RING_CATALOG_REPOSITORY)
    private readonly rings: RingCatalogRepository,
    @Inject(RING_CATALOG_READER) private readonly reader: RingCatalogReader,
    @Inject(CATALOG_ASSETS) private readonly assets: CatalogAssets,
    private readonly glbs: RingGlbChecks,
    private readonly queries: RingCatalogQueries,
  ) {}

  async create(
    request: CatalogTemplateCreateRequest,
  ): Promise<CatalogTemplateDetail> {
    requireUserActor(parseVerifiedActor(request.actor));
    const issues: JsonIssue[] = [];
    codeText(request.code, 'code', issues);
    nameText(request.name, 'name', issues);
    const description = request.description?.trim() ?? '';
    descriptionText(description, 'description', issues);
    const galleryAssetIds = readGallery(request.galleryAssetIds ?? [], issues);
    const geometrySchema = readSchema(request.geometrySchemaJson, issues);
    const stoneRules = await this.readRules(request.stoneRulesJson, issues);
    requireValid(issues);
    const glbAssetId = requireUuid(request.glbAssetId, 'glbAssetId');
    await requireUsable(
      this.assets,
      templateFileUses({ glbAssetId, galleryAssetIds }),
    );
    const id = await refuse(
      this.rings.createTemplate({
        code: request.code,
        name: request.name.trim(),
        description: description || null,
        galleryAssetIds,
        glbAssetId,
        geometrySchema: geometrySchema as GeometrySchema,
        stoneRules: stoneRules as StoneRules,
      }),
      REASONS,
    );
    return this.queries.getTemplate(id, 'ADMIN');
  }

  async update(
    request: CatalogTemplateUpdateRequest,
  ): Promise<CatalogTemplateDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { name, isActive } = request;
    requireChange({
      name,
      description: request.description,
      gallery: request.gallery,
      glbAssetId: request.glbAssetId,
      geometrySchemaJson: request.geometrySchemaJson,
      stoneRulesJson: request.stoneRulesJson,
      isActive,
    });
    const issues: JsonIssue[] = [];
    if (name !== undefined) nameText(name, 'name', issues);
    const description = request.description?.trim();
    if (description) descriptionText(description, 'description', issues);
    const galleryAssetIds =
      request.gallery && readGallery(request.gallery.ids ?? [], issues);
    const geometrySchema =
      request.geometrySchemaJson === undefined
        ? undefined
        : readSchema(request.geometrySchemaJson, issues);
    const stoneRules =
      request.stoneRulesJson === undefined
        ? undefined
        : await this.readRules(request.stoneRulesJson, issues);
    requireValid(issues);
    const glbAssetId =
      request.glbAssetId === undefined
        ? undefined
        : requireUuid(request.glbAssetId, 'glbAssetId');

    const id = requireUuid(request.templateId, 'templateId');
    const expected = readExpectedUpdatedAt(request.expectedUpdatedAt);
    const template = await this.rings.findTemplate(id);
    if (template === null) {
      throw new NotFoundException(CATALOG_REASONS.TEMPLATE_NOT_FOUND);
    }
    if (expected && expected.getTime() !== template.updatedAt.getTime()) {
      throw new ConflictException(CATALOG_REASONS.TEMPLATE_CHANGED);
    }

    const changes = {
      name: name?.trim(),
      description: description === '' ? null : description,
      galleryAssetIds,
      glbAssetId,
      geometrySchema,
      stoneRules,
      isActive,
    };
    const next: StoredTemplate = { ...template, ...withoutUndefined(changes) };
    const newFiles = templateFileUses({ glbAssetId, galleryAssetIds });
    if (newFiles.length > 0) await requireUsable(this.assets, newFiles);
    const checkedVariants =
      (glbAssetId ?? geometrySchema ?? stoneRules)
        ? await this.requireValidVariants(template, next)
        : undefined;
    if (next.isActive) await this.requireReady(template, next);

    await refuse(
      this.rings.saveTemplate({
        template,
        changes,
        checkedVariants,
        actorUserId: userId,
      }),
      REASONS,
    );
    return this.queries.getTemplate(id, 'ADMIN');
  }

  private async readRules(
    json: string,
    issues: JsonIssue[],
  ): Promise<StoneRules | undefined> {
    const value = parseJson(json, 'stoneRules', issues);
    if (value === undefined) return undefined;
    const result = parseStoneRules(value, await this.rings.stoneTypeCodes());
    issues.push(...(result.issues ?? []));
    return result.value;
  }

  /** A template cannot be changed under an active variant that would then be wrong. */
  private async requireValidVariants(
    template: StoredTemplate,
    next: StoredTemplate,
  ): Promise<StoredVariant[]> {
    const variants = await this.rings.activeVariants(template.id);
    const issues: JsonIssue[] = [];
    if (
      next.geometrySchema !== template.geometrySchema ||
      next.stoneRules !== template.stoneRules
    ) {
      const types = await this.rings.stoneTypeCodes();
      for (const variant of variants) {
        issues.push(...configurationIssues(variant, next, types));
      }
    }
    if (next.glbAssetId !== template.glbAssetId) {
      issues.push(
        ...(await this.glbs.mismatchesWith(
          next.glbAssetId,
          variants.filter(({ glbAssetId }) => glbAssetId === null),
        )),
      );
    }
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        CATALOG_REASONS.TEMPLATE_BREAKS_VARIANTS,
        // The paths start with the SKU: they are not fields of the request.
        issues.map(({ code, message }) => ({ code, message })),
      );
    }
    return variants;
  }

  private async requireReady(
    template: StoredTemplate,
    next: StoredTemplate,
  ): Promise<void> {
    let issues: CatalogIssue[] = [];
    if (!template.isActive) {
      issues = [
        ...(await templateFileIssues(this.assets, next)),
        ...(await this.reader.publishIssues(template.id, {
          galleryImages: next.galleryAssetIds.length,
          stoneRules: next.stoneRules,
        })),
      ];
    } else if (
      next.galleryAssetIds.length === 0 &&
      template.galleryAssetIds.length > 0
    ) {
      issues = [
        {
          code: 'GALLERY_EMPTY',
          message: 'Mẫu đang bán cần ít nhất một ảnh',
          field: 'galleryAssetIds',
        },
      ];
    }
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        CATALOG_REASONS.TEMPLATE_NOT_READY,
        issues,
      );
    }
  }
}

function configurationIssues(
  variant: StoredVariant,
  template: StoredTemplate,
  stoneTypes: ReadonlySet<string>,
): JsonIssue[] {
  const rules = parseStoneRulesOverride(
    variant.stoneRulesOverride ?? {},
    template.stoneRules,
    stoneTypes,
    variant.sku,
  );
  if (rules.issues) return rules.issues;
  const spec = parseGeometrySpec(
    variant.geometrySpec,
    template.geometrySchema,
    rules.value.merged,
    variant.sku,
  );
  return spec.issues ?? [];
}

function readGallery(ids: readonly string[], issues: JsonIssue[]): string[] {
  const gallery = ids.map((id, index) =>
    requireUuid(id, `galleryAssetIds[${index}]`),
  );
  if (gallery.length > CATALOG_LIMITS.GALLERY_IMAGES) {
    issues.push(
      invalid('galleryAssetIds', `tối đa ${CATALOG_LIMITS.GALLERY_IMAGES} ảnh`),
    );
  }
  if (new Set(gallery).size !== gallery.length) {
    issues.push(invalid('galleryAssetIds', 'có ảnh bị lặp'));
  }
  return gallery;
}

function readSchema(
  json: string,
  issues: JsonIssue[],
): GeometrySchema | undefined {
  const value = parseJson(json, 'geometrySchema', issues);
  if (value === undefined) return undefined;
  const result = parseGeometrySchema(value);
  issues.push(...(result.issues ?? []));
  return result.value;
}

function withoutUndefined<T extends object>(
  values: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: Exclude<T[K], undefined> };
}
