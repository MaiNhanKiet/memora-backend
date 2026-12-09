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
      glbAssetKey: request.glbAssetKey,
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

    if (request.glbAssetKey !== undefined && !request.glbAssetKey.trim()) {
      throw new BadRequestException('glbAssetKey must not be empty');
    }

    const data: UpdateTemplateInput = {
      ...(request.name !== undefined ? { name: request.name } : {}),
      ...(request.description !== undefined
        ? { description: request.description }
        : {}),
      ...(request.glbAssetKey !== undefined
        ? { glbAssetKey: request.glbAssetKey.trim() }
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
    let expectedUpdatedAt: Date | undefined;
    if (request.expectedUpdatedAt) {
      expectedUpdatedAt = new Date(request.expectedUpdatedAt);
      if (Number.isNaN(expectedUpdatedAt.getTime())) {
        throw new BadRequestException('expectedUpdatedAt must be an ISO date');
      }
    }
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

    const sellableCount =
      await this.repository.countSellableVariantsForTemplate(
        request.templateId,
        new Date(),
      );
    if (sellableCount === 0) {
      throw new BadRequestException(
        'Cannot publish a template without at least one ACTIVE variant that has an active price',
      );
    }

    if (!existing.glbAssetKey?.trim()) {
      throw new ConflictException('TEMPLATE_ASSET_REQUIRED');
    }
    const glbUrl = resolveGlbUrl(existing.glbAssetKey.trim(), this.cdnBaseUrl);
    if (!(await this.assetProbe.isReachable(glbUrl))) {
      throw new ConflictException(`TEMPLATE_ASSET_UNAVAILABLE:${glbUrl}`);
    }

    if (
      existing.galleryImages.filter((image) => image.isPrimary).length !== 1
    ) {
      throw new ConflictException('TEMPLATE_PRIMARY_IMAGE_REQUIRED');
    }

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
