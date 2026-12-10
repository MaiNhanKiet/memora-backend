import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  GemstoneSlotResponse,
  GetTemplate3DAssetsRequest,
  GetTemplateByIdRequest,
  GetTemplateConfigurationOptionsRequest,
  ListTemplatesRequest,
  ListTemplatesResponse,
  Template3DAssetsResponse,
  TemplateConfigurationOptionsResponse,
  TemplateResponse,
} from '@app/contracts';
import {
  CATALOG_CDN_BASE_URL,
  compatibilityRevision,
  DEFAULT_CATALOG_CDN_BASE_URL,
  formatMappingVersion,
  resolveGlbUrl,
  toAnchorNodes,
  toGemstoneOptionResponse,
  toGemstoneSlotResponse,
  toMaterialResponse,
  toTemplateResponse,
  toVariantResponse,
} from './catalog.mapper';
import { CATALOG_STOCK, type CatalogStock } from './catalog-stock.port';
import { engravingAnchorOf } from './engraving-spec';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
  type GemstoneOptionRecord,
  type RingTemplateRecord,
} from './catalog.repository';

async function requireActiveTemplate(
  repository: CatalogRepository,
  templateId: string,
): Promise<RingTemplateRecord> {
  const template = await repository.findTemplateById(templateId);
  if (!template || template.status !== 'ACTIVE') {
    throw new NotFoundException(
      `Template ${templateId} not found or not active`,
    );
  }
  return template;
}

@Injectable()
export class ListTemplatesUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  execute(request: ListTemplatesRequest): Promise<ListTemplatesResponse> {
    return this.cache.read('templates', request, () =>
      this.list(request, 'ACTIVE', false),
    );
  }

  async executeAdmin(
    request: ListTemplatesRequest,
    status?: string,
  ): Promise<ListTemplatesResponse> {
    if (
      status !== undefined &&
      !['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'].includes(status)
    ) {
      throw new BadRequestException('Invalid template status');
    }
    return this.list(request, status, true);
  }

  private async list(
    request: ListTemplatesRequest,
    status: string | undefined,
    includeInactive: boolean,
  ): Promise<ListTemplatesResponse> {
    const page = Math.max(1, request.pagination?.page ?? 1);
    const limit = Math.min(100, Math.max(1, request.pagination?.limit ?? 20));
    const skip = (page - 1) * limit;

    const { rows, total } = await this.repository.findManyTemplates({
      skip,
      take: limit,
      gender: request.gender,
      search: request.search,
      status,
      ...(includeInactive && { includeInactive }),
    });

    const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);

    return {
      data: rows.map((item) => toTemplateResponse(item, this.cdnBaseUrl)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }
}

@Injectable()
export class GetTemplateByIdUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  execute(request: GetTemplateByIdRequest): Promise<TemplateResponse> {
    return this.cache.read('template', request, async () =>
      toTemplateResponse(
        await requireActiveTemplate(this.repository, request.templateId),
        this.cdnBaseUrl,
      ),
    );
  }

  async executeAdmin(templateId: string): Promise<TemplateResponse> {
    const template = await this.repository.findTemplateById(templateId);
    if (!template)
      throw new NotFoundException(`Template ${templateId} not found`);
    const variants = await this.repository.findAllVariantsByTemplateId(
      template.id,
    );
    return {
      ...toTemplateResponse(template, this.cdnBaseUrl),
      variants: variants.map((variant) => toVariantResponse(variant)),
    };
  }
}

@Injectable()
export class GetTemplateConfigurationOptionsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(CATALOG_STOCK) private readonly stock: CatalogStock,
  ) {}

  /** Static options come from the cache; `inStock` is computed on every call. */
  async execute(
    request: GetTemplateConfigurationOptionsRequest,
  ): Promise<TemplateConfigurationOptionsResponse> {
    const options = await this.cache.read(
      'configuration-options',
      request,
      () => this.load(request),
    );
    // One batched lookup. Certified options keep their own availability list, so no flag.
    const { variants: variantStock, gemstoneOptions: optionStock } =
      await this.stock.find({
        variantIds: options.availableVariants.map(({ id }) => id),
        gemstoneOptionIds: options.gemstoneOptions
          .filter(({ isCertified }) => !isCertified)
          .map(({ id }) => id),
      });
    return {
      ...options,
      availableVariants: options.availableVariants.map((variant) => ({
        ...variant,
        inStock: (variantStock.get(variant.id.toLowerCase()) ?? 0) > 0,
      })),
      gemstoneOptions: options.gemstoneOptions.map((option) =>
        option.isCertified
          ? option
          : {
              ...option,
              inStock: (optionStock.get(option.id.toLowerCase()) ?? 0) > 0,
            },
      ),
    };
  }

  private async load(
    request: GetTemplateConfigurationOptionsRequest,
  ): Promise<TemplateConfigurationOptionsResponse> {
    const template = await requireActiveTemplate(
      this.repository,
      request.templateId,
    );

    const [materials, variants, rawSlots] = await Promise.all([
      this.repository.findManyMaterials('ACTIVE'),
      this.repository.findVariantsByTemplateId(
        request.templateId,
        undefined,
        'ACTIVE',
      ),
      this.repository.findGemstoneSlotsByTemplateId(request.templateId),
    ]);

    const slots: GemstoneSlotResponse[] = rawSlots.map((s) =>
      toGemstoneSlotResponse(s, template.id),
    );
    const compatibilities =
      await this.repository.findConfigurationCompatibilities(
        variants.map(({ id }) => id),
      );
    const revisions = await this.repository.findCompatibilityRevisions(
      variants.map(({ id }) => id),
    );
    const byVariantAndGroup = new Map<string, string[]>();
    const options = new Map<string, GemstoneOptionRecord>();
    const groups = new Set(
      rawSlots.map(({ gemstoneGroupId }) => gemstoneGroupId),
    );
    for (const {
      templateVariantId,
      gemstoneGroupId,
      gemstoneOptionId,
      option,
    } of compatibilities) {
      if (!groups.has(gemstoneGroupId)) continue;
      const key = `${templateVariantId}:${gemstoneGroupId}`;
      const ids = byVariantAndGroup.get(key) ?? [];
      ids.push(gemstoneOptionId);
      byVariantAndGroup.set(key, ids);
      options.set(gemstoneOptionId, option);
    }

    return {
      templateId: template.id,
      availableMaterials: materials.map((m) => toMaterialResponse(m)),
      availableVariants: variants.map((v) => toVariantResponse(v)),
      gemstoneSlots: slots,
      gemstoneOptions: Array.from(options.values(), (option) =>
        toGemstoneOptionResponse(option),
      ),
      variantSlotOptions: variants.flatMap(({ id }) =>
        slots.map((slot) => ({
          templateVariantId: id,
          slotId: slot.id,
          slotNumber: slot.slotNumber,
          gemstoneOptionIds:
            byVariantAndGroup.get(`${id}:${slot.gemstoneGroupId}`) ?? [],
          revision:
            revisions.get(`${id}:${slot.gemstoneGroupId}`) ??
            compatibilityRevision([]),
        })),
      ),
      allowedPersonalizationPackages:
        template.designSupportedPersonalizationPackages.length > 0
          ? [...template.designSupportedPersonalizationPackages]
          : ['NONE', 'FINGERPRINT', 'SOUNDWAVE'],
    };
  }
}

@Injectable()
export class GetTemplate3DAssetsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  execute(
    request: GetTemplate3DAssetsRequest,
  ): Promise<Template3DAssetsResponse> {
    return this.cache.read('template-3d-assets', request, () =>
      this.load(request),
    );
  }

  private async load(
    request: GetTemplate3DAssetsRequest,
  ): Promise<Template3DAssetsResponse> {
    const template = await requireActiveTemplate(
      this.repository,
      request.templateId,
    );

    const [rawSlots, engravingRow] = await Promise.all([
      this.repository.findGemstoneSlotsByTemplateId(request.templateId),
      this.repository.findTemplateForEngraving({
        ringTemplateId: request.templateId,
      }),
    ]);

    return {
      templateId: template.id,
      model3dAssetKey: template.glbAssetKey,
      glbUrl: resolveGlbUrl(template.glbAssetKey, this.cdnBaseUrl),
      mappingVersion: formatMappingVersion(template.mappingVersion),
      anchors: toAnchorNodes(
        rawSlots,
        engravingAnchorOf(engravingRow?.engrave_spec_json),
      ),
    };
  }
}
