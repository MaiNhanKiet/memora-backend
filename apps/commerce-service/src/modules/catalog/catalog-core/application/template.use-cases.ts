import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  ArchiveTemplateRequest,
  CreateTemplateRequest,
  PublishTemplateRequest,
  TemplateLifecycleRequest,
  TemplateResponse,
  UpdateTemplateRequest,
} from '@app/contracts';
import {
  CATALOG_CDN_BASE_URL,
  DEFAULT_CATALOG_CDN_BASE_URL,
  parseExpectedUpdatedAt,
  resolveGlbUrl,
  toTemplateResponse,
} from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
  type RingTemplateRecord,
  type UpdateTemplateInput,
} from './catalog.repository';
import {
  TEMPLATE_ASSET_PROBE,
  type TemplateAssetProbe,
} from './template-asset-probe';

/**
 * Publish rules, shared by publish (DRAFT -> ACTIVE) and resume (PAUSED -> ACTIVE): a sellable
 * variant, a reachable GLB and exactly one cover image. Returns the first failing code.
 */
async function firstPublishBlocker(
  repository: CatalogRepository,
  assetProbe: TemplateAssetProbe,
  cdnBaseUrl: string,
  template: RingTemplateRecord,
): Promise<string | undefined> {
  const sellableCount = await repository.countSellableVariantsForTemplate(
    template.id,
    new Date(),
  );
  if (sellableCount === 0) return 'TEMPLATE_NO_SELLABLE_VARIANT';
  if (!template.glbAssetKey?.trim()) return 'TEMPLATE_ASSET_REQUIRED';
  const glbUrl = resolveGlbUrl(template.glbAssetKey.trim(), cdnBaseUrl);
  if (!(await assetProbe.isReachable(glbUrl))) {
    return `TEMPLATE_ASSET_UNAVAILABLE:${glbUrl}`;
  }
  if (template.galleryImages.filter((image) => image.isPrimary).length !== 1) {
    return 'TEMPLATE_PRIMARY_IMAGE_REQUIRED';
  }
  // PS-01..03: every required gemstone group needs at least one stone for each ACTIVE variant;
  // a plain ring or optional groups only pass.
  const missing = await repository.findRequiredGroupsWithoutStones(template.id);
  if (missing.length > 0) {
    return `TEMPLATE_GEMSTONES_REQUIRED:${missing.join(',')}`;
  }
  return undefined;
}

function parseLifecycleExpectedUpdatedAt(
  value: string | undefined,
): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('expectedUpdatedAt must be an ISO date');
  }
  return parsed;
}

async function requireExistingTemplate(
  repository: CatalogRepository,
  templateId: string,
): Promise<RingTemplateRecord> {
  const existing = await repository.findTemplateById(templateId);
  if (!existing) {
    throw new NotFoundException(`Template with ID '${templateId}' not found`);
  }
  return existing;
}

@Injectable()
export class CreateTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: CreateTemplateRequest): Promise<TemplateResponse> {
    const existing = await this.repository.findTemplateByCode(request.code);
    if (existing) {
      throw new ConflictException(
        `Template with code '${request.code}' already exists`,
      );
    }

    const created = await this.repository.createTemplate({
      code: request.code,
      name: request.name,
      description: request.description,
      glbAssetKey: request.glbAssetKey?.trim() ?? '',
      stoneLayout: request.stoneLayout ?? 'NONE',
      designSupportedPersonalizationPackages:
        request.designSupportedPersonalizationPackages ?? ['NONE'],
      status: 'DRAFT',
      createdByUserId: request.createdByUserId,
    });

    await this.cache.invalidate();
    return toTemplateResponse(created, this.cdnBaseUrl);
  }
}

@Injectable()
export class UpdateTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: UpdateTemplateRequest): Promise<TemplateResponse> {
    const existing = await requireExistingTemplate(
      this.repository,
      request.templateId,
    );
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot update an ARCHIVED template');
    }

    // CAT-GLB01: the GLB changes only through upload + apply (validated, mapping_version bump).
    if (request.glbAssetKey !== undefined) {
      throw new BadRequestException('TEMPLATE_GLB_NOT_EDITABLE');
    }

    const data: UpdateTemplateInput = {
      ...(request.name !== undefined ? { name: request.name } : {}),
      ...(request.description !== undefined
        ? { description: request.description }
        : {}),
      ...(request.stoneLayout !== undefined
        ? { stoneLayout: request.stoneLayout }
        : {}),
      ...(request.designSupportedPersonalizationPackages !== undefined
        ? {
            designSupportedPersonalizationPackages:
              request.designSupportedPersonalizationPackages,
          }
        : {}),
      ...(request.expectedUpdatedAt
        ? {
            expectedUpdatedAt: parseExpectedUpdatedAt(
              request.expectedUpdatedAt,
            ),
          }
        : {}),
    };

    const updated = await this.repository.updateTemplate(
      request.templateId,
      data,
    );
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }
}

@Injectable()
export class PublishTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(TEMPLATE_ASSET_PROBE)
    private readonly assetProbe: TemplateAssetProbe,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: PublishTemplateRequest): Promise<TemplateResponse> {
    const expectedUpdatedAt = parseLifecycleExpectedUpdatedAt(
      request.expectedUpdatedAt,
    );
    const existing = await requireExistingTemplate(
      this.repository,
      request.templateId,
    );
    if (existing.status === 'ACTIVE') {
      return toTemplateResponse(existing, this.cdnBaseUrl);
    }
    if (existing.status === 'ARCHIVED') {
      // There is no unarchive path: publish must not bring a retired template back.
      throw new ConflictException('An ARCHIVED template cannot be published');
    }
    if (existing.status === 'PAUSED') {
      // A paused template is already published: it comes back through resume.
      throw new ConflictException('TEMPLATE_PAUSED');
    }

    const blocker = await firstPublishBlocker(
      this.repository,
      this.assetProbe,
      this.cdnBaseUrl,
      existing,
    );
    if (blocker === 'TEMPLATE_NO_SELLABLE_VARIANT') {
      // Kept as the publish answer clients already handle.
      throw new BadRequestException(
        'Cannot publish a template without at least one ACTIVE variant that has an active price',
      );
    }
    if (blocker) throw new ConflictException(blocker);

    const updated = await this.repository.updateTemplate(request.templateId, {
      status: 'ACTIVE',
      ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
    });
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }
}

/**
 * Q5 (docs/plans/active/catalog-variant-stop-selling.md): ACTIVE -> PAUSED hides the template from
 * the public catalog and blocks new quotes, carts and checkouts; orders already placed go on.
 */
@Injectable()
export class PauseTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    const expectedUpdatedAt = parseLifecycleExpectedUpdatedAt(
      request.expectedUpdatedAt,
    );
    const existing = await requireExistingTemplate(
      this.repository,
      request.templateId,
    );
    if (existing.status === 'PAUSED') {
      return toTemplateResponse(existing, this.cdnBaseUrl);
    }
    if (existing.status === 'ARCHIVED') {
      throw new ConflictException('TEMPLATE_ARCHIVED');
    }
    if (existing.status !== 'ACTIVE') {
      throw new ConflictException('TEMPLATE_NOT_ACTIVE');
    }
    const updated = await this.repository.updateTemplate(request.templateId, {
      status: 'PAUSED',
      ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
    });
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }
}

/** Q5: PAUSED -> ACTIVE without a new publish, under the publish rules (409 with the code). */
@Injectable()
export class ResumeTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(TEMPLATE_ASSET_PROBE)
    private readonly assetProbe: TemplateAssetProbe,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    const expectedUpdatedAt = parseLifecycleExpectedUpdatedAt(
      request.expectedUpdatedAt,
    );
    const existing = await requireExistingTemplate(
      this.repository,
      request.templateId,
    );
    if (existing.status === 'ACTIVE') {
      return toTemplateResponse(existing, this.cdnBaseUrl);
    }
    if (existing.status === 'ARCHIVED') {
      throw new ConflictException('TEMPLATE_ARCHIVED');
    }
    if (existing.status !== 'PAUSED') {
      throw new ConflictException('TEMPLATE_NOT_PAUSED');
    }
    const blocker = await firstPublishBlocker(
      this.repository,
      this.assetProbe,
      this.cdnBaseUrl,
      existing,
    );
    if (blocker) throw new ConflictException(blocker);
    const updated = await this.repository.updateTemplate(request.templateId, {
      status: 'ACTIVE',
      ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
    });
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }
}

@Injectable()
export class ArchiveTemplateUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(request: ArchiveTemplateRequest): Promise<TemplateResponse> {
    await requireExistingTemplate(this.repository, request.templateId);

    const updated = await this.repository.updateTemplate(request.templateId, {
      status: 'ARCHIVED',
    });
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }
}
